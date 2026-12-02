const UserService = require("../services/userService");
const Chat = require("../models/Chat");
const supabase = require("../config/supabase");

// @desc    Toggle End-to-End Encryption
// @route   POST /api/privacy/encryption/toggle
// @access  Private
const toggleEncryption = async (req, res) => {
  try {
    const user = await UserService.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    const currentPrivacy =
      user.privacy_settings && typeof user.privacy_settings === "object"
        ? { ...user.privacy_settings }
        : {};
    const newEncryptionState = !(currentPrivacy.encryptionEnabled ?? true);
    currentPrivacy.encryptionEnabled = newEncryptionState;

    await UserService.update(req.user.id, {
      privacy_settings: currentPrivacy,
    });

    res.status(200).json({
      encryptionEnabled: newEncryptionState,
      message: `Encryption ${newEncryptionState ? "Enabled" : "Disabled"}`,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Export User Data (GDPR)
// @route   GET /api/privacy/data/export
// @access  Private
const exportUserData = async (req, res) => {
  try {
    const user = await UserService.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    const { data: chats, error } = await supabase
      .from("chats")
      .select("*")
      .eq("user_id", req.user.id)
      .order("updated_at", { ascending: false });

    if (error) {
      throw error;
    }

    const chatIds = (chats || []).map((c) => c.id);
    let messagesByChatId = {};
    if (chatIds.length > 0) {
      const { data: msgs, error: msgError } = await supabase
        .from("messages")
        .select("id, chat_id, role, content, attachments, created_at")
        .in("chat_id", chatIds)
        .order("created_at", { ascending: true });

      if (msgError) {
        throw msgError;
      }

      messagesByChatId = (msgs || []).reduce((acc, msg) => {
        if (!acc[msg.chat_id]) acc[msg.chat_id] = [];
        acc[msg.chat_id].push(msg);
        return acc;
      }, {});
    }

    const chatHistory = (chats || []).map((chat) => ({
      ...chat,
      messages: messagesByChatId[chat.id] || [],
    }));

    const exportData = {
      userProfile: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        subscription: user.subscription,
        created_at: user.created_at,
      },
      chatHistory,
      exportDate: new Date().toISOString(),
      format: "JSON",
    };

    res.status(200).json(exportData);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Delete User Account & Data
// @route   POST /api/privacy/data/delete
// @access  Private
const deleteUserData = async (req, res) => {
  try {
    const userId = req.user.id;

    // Delete associated messages and chats
    await Chat.deleteMany({ user_id: userId });

    // Delete user
    await UserService.delete(userId);

    res
      .status(200)
      .json({ message: "Account and data permanently deleted." });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Update Retention Policy
// @route   PUT /api/privacy/retention-policy
// @access  Private
const updateRetentionPolicy = async (req, res) => {
  const { days } = req.body;

  try {
    const user = await UserService.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    const currentPrivacy =
      user.privacy_settings && typeof user.privacy_settings === "object"
        ? { ...user.privacy_settings }
        : {};
    currentPrivacy.dataRetentionDays = days;

    await UserService.update(req.user.id, {
      privacy_settings: currentPrivacy,
    });

    res.status(200).json({
      dataRetentionDays: days,
      message: "Retention policy updated",
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Update User Password
// @route   PUT /api/privacy/password/update
// @access  Private
const updatePassword = async (req, res) => {
  const { currentPassword, newPassword } = req.body;

  try {
    // Validate input
    if (!currentPassword || !newPassword) {
      return res
        .status(400)
        .json({
          message: "Please provide both current and new password",
        });
    }

    // Check new password strength
    if (newPassword.length < 6) {
      return res.status(400).json({
        message: "New password must be at least 6 characters long",
      });
    }

    // Find user
    const user = await UserService.findById(req.user.id);

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    // Verify current password
    const isMatch = await UserService.comparePassword(
      currentPassword,
      user.password
    );

    if (!isMatch) {
      return res.status(401).json({ message: "Current password is incorrect" });
    }

    // Update password (will be hashed by UserService)
    await UserService.update(req.user.id, {
      password: newPassword,
    });

    res.status(200).json({
      message: "Password updated successfully",
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

module.exports = {
  toggleEncryption,
  exportUserData,
  deleteUserData,
  updateRetentionPolicy,
  updatePassword,
};
