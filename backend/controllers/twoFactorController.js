const TwoFactor = require("../models/TwoFactor");
const UserService = require("../services/userService");
const SecurityLog = require("../models/SecurityLog");
const {
  generateEmailOTP,
  generateDeviceId,
  isOTPExpired,
  getOTPExpiry,
} = require("../utils/otpGenerator");
const {
  sendOTPEmail,
  send2FAEnabledAlert,
  send2FADisabledAlert,
  sendBackupCodesEmail,
} = require("../utils/emailService");

// @desc    Enable 2FA with Email OTP
// @route   POST /api/2fa/enable
// @access  Private
exports.enable2FA = async (req, res) => {
  try {
    const userId = req.user.id;
    const user = await UserService.findById(userId);

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    if (user.two_factor_enabled) {
      return res.status(400).json({ message: "2FA is already enabled" });
    }

    const { plainCodes, storedCodes } = TwoFactor.generateBackupCodesList(10);
    const existing = await TwoFactor.findOne({ user_id: userId });

    if (!existing) {
      await TwoFactor.create({
        user_id: userId,
        method: "email",
        backup_codes: storedCodes,
      });
    } else {
      await TwoFactor.updateOne(
        { user_id: userId },
        { method: "email", backup_codes: storedCodes }
      );
    }

    await UserService.update(userId, {
      two_factor_enabled: true,
      two_factor_method: "email",
    });

    await send2FAEnabledAlert(user.email, user.name).catch(console.error);
    await sendBackupCodesEmail(user.email, user.name, plainCodes).catch(console.error);
    await SecurityLog.logEvent(userId, "2fa_enabled", true, req, {
      method: "email",
    });

    res.status(200).json({
      message: "Two-Factor Authentication enabled successfully",
      method: "email",
      backupCodes: plainCodes,
    });
  } catch (error) {
    console.error("Enable 2FA error:", error);
    res.status(500).json({ message: "Failed to enable 2FA" });
  }
};

// @desc    Disable 2FA
// @route   POST /api/2fa/disable
// @access  Private
exports.disable2FA = async (req, res) => {
  try {
    const userId = req.user.id;
    const { password } = req.body;

    const user = await UserService.findById(userId);

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    const isMatch = await UserService.comparePassword(password || "", user.password);
    if (!isMatch) {
      return res.status(401).json({ message: "Incorrect password" });
    }

    if (!user.two_factor_enabled) {
      return res.status(400).json({ message: "2FA is not enabled" });
    }

    await UserService.update(userId, {
      two_factor_enabled: false,
      two_factor_method: "none",
    });

    const twoFactor = await TwoFactor.findOne({ user_id: userId });
    if (twoFactor) {
      await TwoFactor.updateOne(
        { user_id: userId },
        {
          method: "none",
          email_otp: null,
          backup_codes: [],
          trusted_devices: [],
        }
      );
    }

    await send2FADisabledAlert(user.email, user.name).catch(console.error);
    await SecurityLog.logEvent(userId, "2fa_disabled", true, req);

    res.status(200).json({
      message: "Two-Factor Authentication disabled successfully",
    });
  } catch (error) {
    console.error("Disable 2FA error:", error);
    res.status(500).json({ message: "Failed to disable 2FA" });
  }
};

// @desc    Send OTP to user's email (during login)
// @route   POST /api/2fa/send-otp
// @access  Public
exports.sendOTP = async (req, res) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({ message: "Email is required" });
    }

    const user = await UserService.findByEmail(email);

    if (!user || !user.two_factor_enabled || user.two_factor_method !== "email") {
      return res.status(200).json({
        message: "If 2FA is enabled, an OTP has been sent to your email",
      });
    }

    const twoFactor = await TwoFactor.findOne({ user_id: user.id });

    if (!twoFactor) {
      return res.status(500).json({ message: "2FA configuration not found" });
    }

    if (TwoFactor.isLocked(twoFactor)) {
      const lockTime = Math.ceil(
        (new Date(twoFactor.locked_until).getTime() - Date.now()) / 1000 / 60
      );
      return res.status(429).json({
        message: `Account temporarily locked. Try again in ${lockTime} minutes`,
        lockedUntil: twoFactor.locked_until,
      });
    }

    const otp = generateEmailOTP();
    const expiresAt = getOTPExpiry(10).toISOString();

    await TwoFactor.updateOne(
      { user_id: user.id },
      { email_otp: { code: otp, expiresAt, attempts: 0 } }
    );

    await sendOTPEmail(user.email, otp, user.name);
    await SecurityLog.logEvent(user.id, "2fa_otp_sent", true, req, {
      method: "email",
    });

    res.status(200).json({
      message: "Verification code sent to your email",
      expiresIn: 600,
    });
  } catch (error) {
    console.error("Send OTP error:", error);
    res.status(500).json({ message: "Failed to send verification code" });
  }
};

// @desc    Verify OTP (during login)
// @route   POST /api/2fa/verify-otp
// @access  Public
exports.verifyOTP = async (req, res) => {
  try {
    const { email, otp, trustDevice } = req.body;

    if (!email || !otp) {
      return res.status(400).json({ message: "Email and OTP are required" });
    }

    const user = await UserService.findByEmail(email);
    if (!user) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    const twoFactor = await TwoFactor.findOne({ user_id: user.id });
    if (!twoFactor) {
      return res.status(500).json({ message: "2FA configuration not found" });
    }

    if (TwoFactor.isLocked(twoFactor)) {
      const lockTime = Math.ceil(
        (new Date(twoFactor.locked_until).getTime() - Date.now()) / 1000 / 60
      );
      return res.status(429).json({
        message: `Account temporarily locked. Try again in ${lockTime} minutes`,
      });
    }

    if (!twoFactor.email_otp || !twoFactor.email_otp.code) {
      return res.status(400).json({ message: "No OTP found. Please request a new one" });
    }

    if (isOTPExpired(twoFactor.email_otp.expiresAt)) {
      return res.status(400).json({ message: "OTP has expired. Please request a new one" });
    }

    if (twoFactor.email_otp.code !== otp) {
      const updated = await TwoFactor.incrementFailedAttempts(twoFactor);
      await SecurityLog.logEvent(user.id, "2fa_verified_failed", false, req, {
        method: "email",
        reason: "invalid_otp",
      });

      return res.status(401).json({
        message: "Invalid verification code",
        attemptsRemaining: Math.max(0, 5 - (updated?.failed_attempts || 1)),
      });
    }

    let deviceId = null;
    const trustedDevices = Array.isArray(twoFactor.trusted_devices)
      ? [...twoFactor.trusted_devices]
      : [];

    if (trustDevice) {
      const userAgent = req.headers["user-agent"] || "unknown";
      const ip = req.ip || req.connection?.remoteAddress || "unknown";
      deviceId = generateDeviceId(userAgent, ip);
      const now = Date.now();

      trustedDevices.push({
        deviceId,
        deviceName: "Web Browser",
        userAgent,
        ip,
        createdAt: new Date(now).toISOString(),
        trustedUntil: new Date(now + 30 * 24 * 60 * 60 * 1000).toISOString(),
      });

      await SecurityLog.logEvent(user.id, "2fa_device_trusted", true, req, {
        deviceId,
      });
    }

    await TwoFactor.updateOne(
      { user_id: user.id },
      {
        email_otp: null,
        failed_attempts: 0,
        locked_until: null,
        last_verified: new Date().toISOString(),
        trusted_devices: trustedDevices,
      }
    );

    await SecurityLog.logEvent(user.id, "2fa_verified_success", true, req, {
      method: "email",
    });

    res.status(200).json({
      message: "Verification successful",
      verified: true,
      deviceId,
    });
  } catch (error) {
    console.error("Verify OTP error:", error);
    res.status(500).json({ message: "Failed to verify OTP" });
  }
};

// @desc    Verify backup code
// @route   POST /api/2fa/verify-backup
// @access  Public
exports.verifyBackupCode = async (req, res) => {
  try {
    const { email, backupCode } = req.body;

    if (!email || !backupCode) {
      return res.status(400).json({ message: "Email and backup code are required" });
    }

    const user = await UserService.findByEmail(email);
    if (!user) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    const twoFactor = await TwoFactor.findOne({ user_id: user.id });
    if (!twoFactor) {
      return res.status(500).json({ message: "2FA configuration not found" });
    }

    if (TwoFactor.isLocked(twoFactor)) {
      const lockTime = Math.ceil(
        (new Date(twoFactor.locked_until).getTime() - Date.now()) / 1000 / 60
      );
      return res.status(429).json({
        message: `Account temporarily locked. Try again in ${lockTime} minutes`,
      });
    }

    const isValid = await TwoFactor.verifyAndConsumeBackupCode(twoFactor, backupCode);
    if (!isValid) {
      const updated = await TwoFactor.incrementFailedAttempts(twoFactor);
      await SecurityLog.logEvent(user.id, "2fa_verified_failed", false, req, {
        method: "backup_code",
        reason: "invalid_code",
      });

      return res.status(401).json({
        message: "Invalid backup code",
        attemptsRemaining: Math.max(0, 5 - (updated?.failed_attempts || 1)),
      });
    }

    await SecurityLog.logEvent(user.id, "2fa_backup_code_used", true, req);

    res.status(200).json({
      message: "Backup code verified successfully",
      verified: true,
      warning: "This backup code has been used and cannot be used again",
    });
  } catch (error) {
    console.error("Verify backup code error:", error);
    res.status(500).json({ message: "Failed to verify backup code" });
  }
};

// @desc    Generate new backup codes
// @route   POST /api/2fa/backup-codes/regenerate
// @access  Private
exports.regenerateBackupCodes = async (req, res) => {
  try {
    const userId = req.user.id;
    const { password } = req.body;

    const user = await UserService.findById(userId);
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    const isMatch = await UserService.comparePassword(password || "", user.password);
    if (!isMatch) {
      return res.status(401).json({ message: "Incorrect password" });
    }

    if (!user.two_factor_enabled) {
      return res.status(400).json({ message: "2FA is not enabled" });
    }

    const twoFactor = await TwoFactor.findOne({ user_id: userId });
    if (!twoFactor) {
      return res.status(500).json({ message: "2FA configuration not found" });
    }

    const { plainCodes, storedCodes } = TwoFactor.generateBackupCodesList(10);
    await TwoFactor.updateOne({ user_id: userId }, { backup_codes: storedCodes });

    await sendBackupCodesEmail(user.email, user.name, plainCodes).catch(console.error);
    await SecurityLog.logEvent(userId, "2fa_backup_codes_generated", true, req);

    res.status(200).json({
      message: "New backup codes generated successfully",
      backupCodes: plainCodes,
    });
  } catch (error) {
    console.error("Regenerate backup codes error:", error);
    res.status(500).json({ message: "Failed to generate backup codes" });
  }
};

// @desc    Get 2FA status
// @route   GET /api/2fa/status
// @access  Private
exports.get2FAStatus = async (req, res) => {
  try {
    const userId = req.user.id;
    const user = await UserService.findById(userId);

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    const twoFactor = await TwoFactor.findOne({ user_id: userId });
    const now = Date.now();

    const status = {
      enabled: !!user.two_factor_enabled,
      method: user.two_factor_method || "none",
      backupCodesRemaining: 0,
      trustedDevices: [],
    };

    if (twoFactor) {
      const codes = Array.isArray(twoFactor.backup_codes) ? twoFactor.backup_codes : [];
      const devices = Array.isArray(twoFactor.trusted_devices) ? twoFactor.trusted_devices : [];
      status.backupCodesRemaining = codes.filter((bc) => !bc.used).length;
      status.trustedDevices = devices
        .filter((d) => new Date(d.trustedUntil).getTime() > now)
        .map((d) => ({
          deviceId: d.deviceId,
          deviceName: d.deviceName,
          createdAt: d.createdAt,
          expiresAt: d.trustedUntil,
        }));
    }

    res.status(200).json(status);
  } catch (error) {
    console.error("Get 2FA status error:", error);
    res.status(500).json({ message: "Failed to get 2FA status" });
  }
};

// @desc    Check if device is trusted
// @route   POST /api/2fa/check-device
// @access  Public
exports.checkTrustedDevice = async (req, res) => {
  try {
    const { email, deviceId } = req.body;

    if (!email || !deviceId) {
      return res.status(400).json({ message: "Email and device ID are required" });
    }

    const user = await UserService.findByEmail(email);
    if (!user || !user.two_factor_enabled) {
      return res.status(200).json({ trusted: false });
    }

    const twoFactor = await TwoFactor.findOne({ user_id: user.id });
    if (!twoFactor) {
      return res.status(200).json({ trusted: false });
    }

    res.status(200).json({ trusted: TwoFactor.isDeviceTrusted(twoFactor, deviceId) });
  } catch (error) {
    console.error("Check trusted device error:", error);
    res.status(500).json({ message: "Failed to check device" });
  }
};

// @desc    Remove trusted device
// @route   DELETE /api/2fa/trusted-device/:deviceId
// @access  Private
exports.removeTrustedDevice = async (req, res) => {
  try {
    const userId = req.user.id;
    const { deviceId } = req.params;

    const twoFactor = await TwoFactor.findOne({ user_id: userId });
    if (!twoFactor) {
      return res.status(404).json({ message: "2FA configuration not found" });
    }

    const filteredDevices = (Array.isArray(twoFactor.trusted_devices)
      ? twoFactor.trusted_devices
      : []
    ).filter((d) => d.deviceId !== deviceId);

    await TwoFactor.updateOne(
      { user_id: userId },
      { trusted_devices: filteredDevices }
    );

    await SecurityLog.logEvent(userId, "2fa_device_removed", true, req, {
      deviceId,
    });

    res.status(200).json({ message: "Device removed successfully" });
  } catch (error) {
    console.error("Remove trusted device error:", error);
    res.status(500).json({ message: "Failed to remove device" });
  }
};
