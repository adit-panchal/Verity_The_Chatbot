import { useState, useEffect, useRef } from "react";
import { Menu, TrendingUp } from "lucide-react"; // 👉 Added TrendingUp here!
import { useLanguage } from "../context/LanguageContext";
import {
  chatService,
  API_BASE_PATH,
  UPLOADS_BASE_PATH,
} from "../services/api";
import {
  exportChatAsMarkdown,
  exportChatAsText,
  exportChatAsPDF,
} from "../utils/exportChat";
import Sidebar from "../components/Sidebar";
import ChatBox from "../components/ChatBox";
import SettingsModal from "../components/SettingsModal";
import LanguageSelector from "../components/LanguageSelector";
import UserInfoModal from "../components/UserInfoModal";
import UpgradeModal from "../components/UpgradeModal";
import PrivacySettingsModal from "../components/PrivacySettingsModal";
import DeleteConfirmationModal from "../components/DeleteConfirmationModal";
import { useAuth } from "../context/AuthContext";
import "../styles/ChatDashboard.css";

const TIER_RANK = { free: 0, pro: 1, enterprise: 2 };

const DEFAULT_MODELS = [
  {
    id: "openai/gpt-oss-20b",
    name: "GPT-OSS 20B",
    shortName: "OSS 20B",
    tag: "Free",
    tier: "free",
  },
  {
    id: "llama-3.1-8b-instant",
    name: "Llama 3.1 8B",
    shortName: "Llama 3.1",
    tag: "Pro",
    tier: "pro",
  },
  {
    id: "qwen/qwen3.8-27b",
    name: "Qwen 3.8 27B",
    shortName: "Qwen 3.8",
    tag: "Enterprise",
    tier: "enterprise",
  },
  {
    id: "openai/gpt-oss-120b",
    name: "GPT-OSS 120B",
    shortName: "OSS 120B",
    tag: "Enterprise",
    tier: "enterprise",
  },
  {
    id: "llama-3.3-70b-versatile",
    name: "Llama 3.3 70B",
    shortName: "Llama 3.3",
    tag: "Enterprise",
    tier: "enterprise",
  },
  {
    id: "meta-llama/llama-4-scout-17b-16e-instruct",
    name: "Llama 4 Scout",
    shortName: "L4 Scout",
    tag: "Enterprise",
    tier: "enterprise",
  },
  {
    id: "meta-llama/llama-4-maverick-17b-128e-instruct",
    name: "Llama 4 Maverick",
    shortName: "L4 Mav",
    tag: "Enterprise",
    tier: "enterprise",
  },
];

const PLAN_LIMITS = {
  free: { maxMessages: 10, allowUploads: false, allowGpt4: false },
  pro: { maxMessages: 100, allowUploads: true, allowGpt4: true },
  enterprise: { maxMessages: Infinity, allowUploads: true, allowGpt4: true },
};

const getChatId = (chat) => chat?._id || chat?.id || null;

const isChatId = (chatId, expectedId) =>
  chatId != null &&
  expectedId != null &&
  String(chatId) === String(expectedId);

const ChatDashboard = () => {
  const [chats, setChats] = useState([]);
  const [currentChatId, setCurrentChatId] = useState(null);
  const [currentChat, setCurrentChat] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [abortController, setAbortController] = useState(null);
  const skipFetchForChatIdRef = useRef(null);
  const chatFetchRequestRef = useRef(0);
  const chatSelectionVersionRef = useRef(0);
  const { user, activePlan, loading: authLoading } = useAuth();

  const [availableModels, setAvailableModels] = useState(DEFAULT_MODELS);

  // Initialize model from localStorage or default to first free model
  const [selectedModel, setSelectedModel] = useState(() => {
    const saved = localStorage.getItem("selectedModel");
    if (!saved || saved === "gpt-3.5-turbo") return "openai/gpt-oss-20b";
    if (saved === "gpt-4") return "qwen/qwen3.8-27b";
    return saved;
  });

  // Load live model catalog from backend
  useEffect(() => {
    chatService
      .getModels()
      .then(({ data }) => {
        if (Array.isArray(data) && data.length > 0) {
          setAvailableModels(data);
        }
      })
      .catch((err) => {
        console.warn("[Models] Using default model list:", err.message);
      });
  }, []);

  // Persist model selection
  useEffect(() => {
    if (selectedModel) {
      localStorage.setItem("selectedModel", selectedModel);
    }
  }, [selectedModel]);

  // Validate model against available models and active plan tier
  useEffect(() => {
    if (authLoading) return;

    const userTier = activePlan?.id || "free";
    const userRank = TIER_RANK[userTier] ?? 0;
    const defaultFreeModel =
      availableModels.find((m) => m.tier === "free")?.id ||
      availableModels[0]?.id ||
      "openai/gpt-oss-20b";

    const currentModelObj = availableModels.find((m) => m.id === selectedModel);
    if (!currentModelObj) {
      setSelectedModel(defaultFreeModel);
      return;
    }

    const modelRank = TIER_RANK[currentModelObj.tier] ?? 2;
    if (modelRank > userRank) {
      setSelectedModel(defaultFreeModel);
    }
  }, [activePlan, selectedModel, authLoading, availableModels]);

  // App State
  const { language: currentLanguage, changeLanguage: setCurrentLanguage } =
    useLanguage();

  // Responsive State
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [isMobile, setIsMobile] = useState(window.innerWidth <= 992);
  const [showSettings, setShowSettings] = useState(false);
  const [showLanguageModal, setShowLanguageModal] = useState(false);
  const [showUserInfoModal, setShowUserInfoModal] = useState(false);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [chatToDelete, setChatToDelete] = useState(null);

  const userId = user?._id || user?.id || null;

  useEffect(() => {
    const handleResize = () => {
      const mobile = window.innerWidth <= 992;
      setIsMobile(mobile);
      if (mobile) {
        setSidebarOpen(false); // Close sidebar on mobile by default
      } else {
        setSidebarOpen(true); // Open sidebar on desktop
      }
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // Load cached chats immediately on login/mount, then refresh in background
  useEffect(() => {
    if (!userId) {
      setChats([]);
      return;
    }

    try {
      const cached = sessionStorage.getItem(`chats_${userId}`);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) {
          setChats(parsed);
        }
      }
    } catch {
      // Ignore corrupt cache
    }

    fetchChats(userId);
  }, [userId]);

  useEffect(() => {
    if (isStreaming) return;
    if (currentChatId) {
      if (isChatId(skipFetchForChatIdRef.current, currentChatId)) {
        skipFetchForChatIdRef.current = null;
        if (isMobile) setSidebarOpen(false);
        return;
      }
      skipFetchForChatIdRef.current = null;
      fetchChatById(currentChatId);
      if (isMobile) setSidebarOpen(false);
    } else {
      chatFetchRequestRef.current += 1;
      setCurrentChat(null);
      if (!isStreaming) setLoading(false);
    }
  }, [currentChatId, isStreaming, isMobile]);

  const fetchChats = async (targetUserId = userId) => {
    try {
      const { data } = await chatService.getChats();
      const chatList = Array.isArray(data) ? data : [];
      setChats(chatList);
      if (targetUserId) {
        try {
          sessionStorage.setItem(`chats_${targetUserId}`, JSON.stringify(chatList));
        } catch {
          // Ignore storage quota errors
        }
      }
    } catch (err) {
      console.error(err);
      setError("Failed to load chats");
    }
  };

  const fetchChatById = async (id) => {
    const requestId = ++chatFetchRequestRef.current;
    let hasCached = false;
    try {
      const cached = sessionStorage.getItem(`chat_${id}`);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && isChatId(getChatId(parsed), id) && Array.isArray(parsed.messages)) {
          setCurrentChat(parsed);
          setLoading(false);
          hasCached = true;
        }
      }
    } catch {
      // Ignore corrupt cache
    }

    try {
      if (!hasCached) setLoading(true);
      setError("");
      const { data } = await chatService.getChatById(id);
      if (requestId !== chatFetchRequestRef.current) return;
      if (!data || !isChatId(getChatId(data), id)) {
        throw new Error("The server returned a different chat.");
      }
      if (!Array.isArray(data.messages)) {
        throw new Error("The server returned an invalid chat history.");
      }

      // Process attachments to include full URL
      data.messages.forEach((msg) => {
        if (Array.isArray(msg.attachments)) {
          msg.attachments.forEach((att) => {
            if (att?.filename && !att.url) {
              att.url = `${UPLOADS_BASE_PATH}/${att.filename}`;
            }
          });
        }
      });

      setCurrentChat(data);
      try {
        sessionStorage.setItem(`chat_${id}`, JSON.stringify(data));
      } catch {
        // Ignore storage quota errors
      }
    } catch (err) {
      console.error(`[ChatDashboard] Failed to load chat ${id}:`, err);
      if (requestId === chatFetchRequestRef.current) {
        const responseMessage = err.response?.data?.message;
        const statusCode = err.response?.status;
        const errorMessage =
          responseMessage || err.message || "Failed to load chat details";
        setError(statusCode ? `${errorMessage} (HTTP ${statusCode})` : errorMessage);
      }
    } finally {
      if (requestId === chatFetchRequestRef.current) {
        setLoading(false);
      }
    }
  };

  const handleNewChat = () => {
    chatSelectionVersionRef.current += 1;
    chatFetchRequestRef.current += 1;
    skipFetchForChatIdRef.current = null;
    setCurrentChatId(null);
    setCurrentChat(null);
    if (isMobile) setSidebarOpen(false);
  };

  const handleSelectChat = (chatId) => {
    if (isChatId(chatId, currentChatId)) {
      if (!currentChat && !loading && !isStreaming) {
        fetchChatById(chatId);
      }
      return;
    }
    chatSelectionVersionRef.current += 1;
    chatFetchRequestRef.current += 1;
    skipFetchForChatIdRef.current = null;
    setCurrentChatId(chatId);
    setCurrentChat(null);
  };

  const handleStopGeneration = () => {
    if (abortController) {
      abortController.abort();
      setAbortController(null);
      setIsStreaming(false);
      setLoading(false);
    }
  };

  const handleSendMessage = async (message, useSearch = false, files = []) => {
    // 1. Check Plan Limits
    const planKey = activePlan?.id || "free";
    const limits = PLAN_LIMITS[planKey] || PLAN_LIMITS.free;

    // Check Message Limit
    const today = new Date().toDateString();
    const storedCount = JSON.parse(
      localStorage.getItem("dailyMessageCount") || "{}",
    );
    const currentCount = storedCount[today] || 0;

    if (currentCount >= limits.maxMessages) {
      setError("RATE_LIMIT: Daily message limit reached.");
      return;
    }

    const requestedChatId = currentChatId;
    const selectionVersion = chatSelectionVersionRef.current;
    let responseChatId = requestedChatId;

    try {
      setLoading(true);
      setError("");
      setIsStreaming(true);

      // Increment local counter
      storedCount[today] = currentCount + 1;
      localStorage.setItem("dailyMessageCount", JSON.stringify(storedCount));

      // Create new AbortController for this request
      const controller = new AbortController();
      setAbortController(controller);

      // Process attachments
      const attachments = files.map((file) => ({
        originalName: file.name,
        mimetype: file.type,
        size: file.size,
        url: URL.createObjectURL(file), // Generate Blob URL for preview
      }));

      // Optimistic Update
      const userMessage = { role: "user", content: message, attachments };
      const placeholderAssistant = {
        role: "assistant",
        content: "",
        streaming: true,
        status: null,
      };

      setCurrentChat((prev) => {
        const prevMessages = prev?.messages || [];
        // If prev is null, we shouldn't spread it. Use an object literal for new chats.
        const baseChat = prev || { messages: [] };
        return {
          ...baseChat,
          messages: [...prevMessages, userMessage, placeholderAssistant],
        };
      });

      const token = user?.token || "";

      // Use FormData if files are present
      let body;
      let headers = {
        Authorization: `Bearer ${token}`,
      };

      if (files && files.length > 0) {
        body = new FormData();
        body.append("message", message);
        if (currentChatId) body.append("chatId", currentChatId);
        body.append("useSearch", useSearch);
        body.append("language", currentLanguage);
        body.append("model", selectedModel);
        files.forEach((file) => {
          body.append("files", file);
        });
        // Don't set Content-Type header for FormData, browser will set it with boundary
      } else {
        headers["Content-Type"] = "application/json";
        body = JSON.stringify({
          message,
          chatId: currentChatId,
          useSearch,
          language: currentLanguage,
          model: selectedModel, // Pass the selected model
        });
      }

      const response = await fetch(`${API_BASE_PATH}/chats`, {
        method: "POST",
        headers,
        body,
        signal: controller.signal,
      });

      // 👉 Updated to intercept Rate Limit specifically
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));

        if (response.status === 429) {
          throw new Error(
            `RATE_LIMIT:${errorData.error || "Hourly limit reached."}`,
          );
        }

        throw new Error(
          errorData.message ||
            `HTTP ${response.status}: Failed to send message`,
        );
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let assistantText = "";
      let buffer = ""; // Added buffer for streaming
      let lastUpdateTime = 0;
      const THROTTLE_MS = 40;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const messages = buffer.split("\n\n");
        buffer = messages.pop() || "";

        for (const msg of messages) {
          const line = msg.trim();
          if (line.startsWith("data: ")) {
            try {
              const dataStr = line.substring(6);
              if (!dataStr || dataStr === "[DONE]") continue;
              const data = JSON.parse(dataStr);

              if (data.type === "start") {
                responseChatId = data.chatId;
                if (!requestedChatId) {
                  if (selectionVersion === chatSelectionVersionRef.current) {
                    skipFetchForChatIdRef.current = data.chatId;
                    setCurrentChatId(data.chatId);
                    setCurrentChat((prev) =>
                      prev && !getChatId(prev)
                        ? { ...prev, _id: data.chatId, id: data.chatId }
                        : prev,
                    );
                  }
                  fetchChats();
                }
              } else if (data.type === "user_message") {
                setCurrentChat((prev) => {
                  if (!prev || !Array.isArray(prev.messages)) return prev;
                  if (!isChatId(getChatId(prev), responseChatId)) return prev;

                  const newMessages = [...prev.messages];
                  const userMessageIndex = newMessages.length - 2;
                  if (
                    newMessages[newMessages.length - 1]?.role !== "assistant" ||
                    newMessages[userMessageIndex]?.role !== "user"
                  ) {
                    return prev;
                  }

                  newMessages[userMessageIndex] = {
                    ...newMessages[userMessageIndex],
                    id: data.messageId,
                    _id: data.messageId,
                    chat_id: data.chatId,
                  };
                  return { ...prev, messages: newMessages };
                });
              } else if (data.type === "search_start") {
                setCurrentChat((prev) => {
                  if (!prev || !Array.isArray(prev.messages)) return prev;
                  if (!isChatId(getChatId(prev), responseChatId)) return prev;
                  const newMessages = [...prev.messages];
                  const lastIdx = newMessages.length - 1;
                  newMessages[lastIdx] = {
                    ...newMessages[lastIdx],
                    status: "searching",
                  };
                  return { ...prev, messages: newMessages };
                });
              } else if (data.type === "search_complete") {
                setCurrentChat((prev) => {
                  if (!prev || !Array.isArray(prev.messages)) return prev;
                  if (!isChatId(getChatId(prev), responseChatId)) return prev;
                  const newMessages = [...prev.messages];
                  const lastIdx = newMessages.length - 1;
                  newMessages[lastIdx] = {
                    ...newMessages[lastIdx],
                    status: "generating",
                    searchResults: data.results,
                  };
                  return { ...prev, messages: newMessages };
                });
              } else if (data.type === "chunk") {
                assistantText += data.chunk;

                // Throttle UI updates to prevent "unstable" jumping
                const now = Date.now();
                if (now - lastUpdateTime > THROTTLE_MS) {
                  lastUpdateTime = now;
                  setCurrentChat((prev) => {
                    if (!prev || !Array.isArray(prev.messages)) return prev;
                    if (!isChatId(getChatId(prev), responseChatId)) return prev;
                    const newMessages = [...prev.messages];
                    if (newMessages.length > 0) {
                      const lastIdx = newMessages.length - 1;
                      newMessages[lastIdx] = {
                        ...newMessages[lastIdx],
                        content: assistantText,
                        streaming: true,
                        status: null,
                      };
                    }
                    return { ...prev, messages: newMessages };
                  });
                }
              } else if (data.type === "done") {
                setCurrentChat((prev) => {
                  if (!prev || !Array.isArray(prev.messages)) return prev;
                  if (!isChatId(getChatId(prev), responseChatId)) return prev;
                  const newMessages = [...prev.messages];
                  if (newMessages.length > 0) {
                    const lastIdx = newMessages.length - 1;
                    newMessages[lastIdx] = {
                      ...newMessages[lastIdx],
                      content: assistantText,
                      streaming: false,
                      status: null,
                    };
                  }
                  return { ...prev, messages: newMessages };
                });
                setIsStreaming(false);
                setLoading(false);
              } else if (data.type === "error") {
                setError(data.error);
                setLoading(false);
                setIsStreaming(false);
              }
            } catch (e) {
              console.error("Parse error in stream:", e, "Raw:", line);
            }
          }
        }
      }
    } catch (err) {
      setCurrentChat((prev) => {
        if (!prev || !Array.isArray(prev.messages)) return prev;
        if (
          responseChatId
            ? !isChatId(getChatId(prev), responseChatId)
            : getChatId(prev) != null
        ) {
          return prev;
        }
        const last = prev.messages[prev.messages.length - 1];
        if (last?.role === "assistant" && !last.content) {
          return { ...prev, messages: prev.messages.slice(0, -1) };
        }
        if (last?.role === "assistant" && last.streaming) {
          const updated = [...prev.messages];
          updated[updated.length - 1] = { ...last, streaming: false, status: null };
          return { ...prev, messages: updated };
        }
        return prev;
      });
      if (err.name === "AbortError") {
        setError("Generation stopped");
      } else {
        setError(err.message || "Failed to send message");
      }
    } finally {
      setCurrentChat((prev) => {
        if (!prev || !Array.isArray(prev.messages)) return prev;
        if (
          responseChatId
            ? !isChatId(getChatId(prev), responseChatId)
            : getChatId(prev) != null
        ) {
          return prev;
        }
        const last = prev.messages[prev.messages.length - 1];
        if (last?.role === "assistant" && (last.streaming || last.status)) {
          const updated = [...prev.messages];
          updated[updated.length - 1] = {
            ...last,
            streaming: false,
            status: null,
          };
          return { ...prev, messages: updated };
        }
        return prev;
      });
      setAbortController(null);
      setIsStreaming(false);
      setLoading(false);
    }
  };

  const handleDeleteChat = (id) => {
    const chat = chats.find((c) => (c._id || c.id) === id);
    setChatToDelete(chat);
    setShowDeleteModal(true);
  };

  const confirmDeleteChat = async () => {
    if (!chatToDelete) return;
    const targetId = chatToDelete._id || chatToDelete.id;
    const prevChats = chats;
    const prevChatId = currentChatId;
    const prevCurrentChat = currentChat;

    // Optimistically close modal and update UI immediately so it never feels frozen
    setShowDeleteModal(false);
    setChatToDelete(null);
    setChats((prev) => prev.filter((c) => (c._id || c.id) !== targetId));
    if (currentChatId === targetId) {
      skipFetchForChatIdRef.current = null;
      setCurrentChatId(null);
      setCurrentChat(null);
    }

    try {
      await chatService.deleteChat(targetId);
    } catch (err) {
      console.error(err);
      setChats(prevChats);
      if (prevChatId === targetId) {
        setCurrentChatId(prevChatId);
        setCurrentChat(prevCurrentChat);
      }
      setError("Failed to delete chat");
    }
  };

  const handleClearHistory = async () => {
    if (window.confirm("Clear all chat history?")) {
      try {
        await chatService.clearChats();
        setChats([]);
        setCurrentChatId(null);
      } catch (err) {
        console.error(err);
        setError("Failed to clear history");
      }
    }
  };

  const handleExportAsMarkdown = () => {
    if (currentChat && currentChat.messages.length > 0) {
      const chatTitle = currentChat.title || "Chat";
      exportChatAsMarkdown(currentChat.messages, chatTitle);
    }
  };

  const handleExportAsText = () => {
    if (currentChat && currentChat.messages.length > 0) {
      const chatTitle = currentChat.title || "Chat";
      exportChatAsText(currentChat.messages, chatTitle);
    }
  };

  const handleExportAsPDF = async (messageIndex) => {
    if (currentChat && currentChat.messages.length > 0) {
      const chatTitle = currentChat.title || "Solution";

      // If a specific message is selected (e.g., via the PDF button on a message), export only that.
      // otherwise export the whole chat.
      let messagesToExport = currentChat.messages;

      if (typeof messageIndex === "number" && messageIndex >= 0) {
        // We only want the specific message.
        // If it's an assistant message, it likely contains the full solution.
        messagesToExport = [currentChat.messages[messageIndex]];
      }

      await exportChatAsPDF(messagesToExport, chatTitle);
    }
  };

  const handleEditMessage = async (messageIndex, newContent) => {
    const message = currentChat?.messages?.[messageIndex];
    let editMessageId = message?.id || message?._id;
    const chatId = message?.chat_id || getChatId(currentChat);

    if (message?.role !== "user" || !chatId) {
      setError("This prompt cannot be edited until its chat is saved.");
      return;
    }

    if (!editMessageId) {
      try {
        const { data } = await chatService.getChatById(chatId);
        const savedMessage = data?.messages?.[messageIndex];
        editMessageId = savedMessage?.id || savedMessage?._id;

        if (
          !isChatId(getChatId(data), chatId) ||
          savedMessage?.role !== "user" ||
          savedMessage.content !== message.content ||
          !editMessageId
        ) {
          setError("This prompt could not be matched to its saved message.");
          return;
        }

        setCurrentChat((prev) => {
          if (!isChatId(getChatId(prev), chatId) || !prev.messages) return prev;
          const messages = [...prev.messages];
          messages[messageIndex] = {
            ...messages[messageIndex],
            id: editMessageId,
            _id: editMessageId,
            chat_id: chatId,
          };
          return { ...prev, messages };
        });
      } catch (err) {
        console.error("Failed to load the saved prompt before editing:", err);
        setError("Failed to load the saved prompt for editing.");
        return;
      }
    }

    handleRegenerateMessage(messageIndex + 1, {
      editedContent: newContent,
      editMessageId,
      chatId,
    });
  };

  const handleRegenerateMessage = async (messageIndex, editOptions = {}) => {
    const { editedContent, editMessageId } = editOptions;
    const isEditedPrompt = Boolean(editMessageId);
    let targetChatId = null;

    try {
      // Get the user message before the assistant message
      if (messageIndex === 0) return;

      const userMessageIndex = messageIndex - 1;
      const currentUserMessage = currentChat?.messages?.[userMessageIndex];
      if (currentUserMessage?.role !== "user") return;
      targetChatId =
        editOptions.chatId ||
        currentUserMessage.chat_id ||
        getChatId(currentChat);
      if (!targetChatId || !isChatId(getChatId(currentChat), targetChatId)) {
        return;
      }

      const userMessage = isEditedPrompt
        ? editedContent
        : currentUserMessage.content;
      if (isEditedPrompt && !userMessage?.trim()) return;

      const originalMessages = currentChat.messages;

      setLoading(true);
      setError("");
      setIsStreaming(true);

      // Create new AbortController for this request
      const controller = new AbortController();
      setAbortController(controller);

      // Remove the old assistant message and add a new placeholder
      setCurrentChat((prev) => {
        if (!prev || !Array.isArray(prev.messages)) return prev;
        if (!isChatId(getChatId(prev), targetChatId)) return prev;
        const newMessages = prev.messages.slice(
          0,
          isEditedPrompt ? userMessageIndex + 1 : messageIndex,
        );
        if (isEditedPrompt) {
          newMessages[userMessageIndex] = {
            ...newMessages[userMessageIndex],
            content: userMessage,
          };
        }
        newMessages.push({
          role: "assistant",
          content: "",
          streaming: true,
          status: null,
        });
        return { ...prev, messages: newMessages };
      });

      const token = user?.token || "";
      const requestBody = {
        message: userMessage,
        chatId: targetChatId,
        language: currentLanguage,
        model: selectedModel,
      };
      if (isEditedPrompt) {
        requestBody.editMessageId = editMessageId;
      }

      const response = await fetch(`${API_BASE_PATH}/chats`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(requestBody),
        signal: controller.signal,
      });

      // 👉 Updated to intercept Rate Limit specifically
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        if (isEditedPrompt) {
          setCurrentChat((prev) =>
            isChatId(getChatId(prev), targetChatId)
              ? { ...prev, messages: originalMessages }
              : prev,
          );
        }
        if (response.status === 429) {
          throw new Error(
            `RATE_LIMIT:${errorData.error || "Hourly limit reached."}`,
          );
        }
        throw new Error(errorData.message || "Failed to regenerate message");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let assistantText = "";
      let buffer = ""; // Added buffer for streaming

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const messages = buffer.split("\n\n");
        buffer = messages.pop() || "";

        for (const msg of messages) {
          const line = msg.trim();
          if (line.startsWith("data: ")) {
            try {
              const dataStr = line.substring(6);
              if (!dataStr || dataStr === "[DONE]") continue;
              const data = JSON.parse(dataStr);

              if (data.type === "chunk") {
                assistantText += data.chunk;
                setCurrentChat((prev) => {
                  if (!prev || !Array.isArray(prev.messages)) return prev;
                  if (!isChatId(getChatId(prev), targetChatId)) return prev;
                  const newMessages = [...prev.messages];
                  if (newMessages.length > 0) {
                    const lastIdx = newMessages.length - 1;
                    newMessages[lastIdx] = {
                      ...newMessages[lastIdx],
                      content: assistantText,
                      streaming: true,
                      status: null,
                    };
                  }
                  return { ...prev, messages: newMessages };
                });
              } else if (data.type === "done") {
                setCurrentChat((prev) => {
                  if (!prev || !Array.isArray(prev.messages)) return prev;
                  if (!isChatId(getChatId(prev), targetChatId)) return prev;
                  const newMessages = [...prev.messages];
                  if (newMessages.length > 0) {
                    const lastIdx = newMessages.length - 1;
                    newMessages[lastIdx] = {
                      ...newMessages[lastIdx],
                      content: assistantText,
                      streaming: false,
                      status: null,
                    };
                  }
                  return { ...prev, messages: newMessages };
                });
                setIsStreaming(false);
                setLoading(false);
              } else if (data.type === "error") {
                setError(data.error);
              }
            } catch (e) {
              console.error("Parse error in stream:", e, "Raw:", line);
            }
          }
        }
      }
    } catch (err) {
      if (err.name === "AbortError") {
        setError("Regeneration stopped");
      } else {
        setError(err.message || "Failed to regenerate message");
      }
    } finally {
      setCurrentChat((prev) => {
        if (!prev || !Array.isArray(prev.messages)) return prev;
        if (targetChatId && !isChatId(getChatId(prev), targetChatId)) return prev;
        const last = prev.messages[prev.messages.length - 1];
        if (last?.role === "assistant" && !last.content) {
          return { ...prev, messages: prev.messages.slice(0, -1) };
        }
        if (last?.role === "assistant" && (last.streaming || last.status)) {
          const updated = [...prev.messages];
          updated[updated.length - 1] = {
            ...last,
            streaming: false,
            status: null,
          };
          return { ...prev, messages: updated };
        }
        return prev;
      });
      setAbortController(null);
      setIsStreaming(false);
      setLoading(false);
    }
  };

  const getDisplayTitle = () => {
    if (!currentChat || !currentChat.title) return "Verity The ChatBot";
    // Truncate to 20 characters for better mobile visibility
    const title = currentChat.title;
    return title.length > 20 ? title.substring(0, 20) + "..." : title;
  };

  const handleRenameChat = async (id, newTitle) => {
    try {
      await chatService.updateChat(id, newTitle);
      setChats(
        chats.map((c) => ((c._id || c.id) === id ? { ...c, title: newTitle } : c)),
      );
      if (currentChat && (currentChat._id || currentChat.id) === id) {
        setCurrentChat({ ...currentChat, title: newTitle });
      }
    } catch (err) {
      console.error(err);
      setError("Failed to rename chat");
    }
  };

  return (
    <div
      className={`dashboard-container ${!sidebarOpen ? "sidebar-collapsed" : ""}`}
    >
      <div className="dashboard-main">
        {isMobile && (
          <div
            className={`sidebar-overlay ${sidebarOpen ? "active" : ""}`}
            onClick={() => setSidebarOpen(false)}
          />
        )}
        <div className={`sidebar-container ${sidebarOpen ? "open" : ""}`}>
          <Sidebar
            chats={chats}
            currentChatId={currentChatId}
            onSelectChat={handleSelectChat}
            onNewChat={handleNewChat}
            onDeleteChat={handleDeleteChat}
            onRenameChat={handleRenameChat}
            onClearHistory={handleClearHistory}
            onToggleSidebar={() => setSidebarOpen(!sidebarOpen)}
            sidebarOpen={sidebarOpen}
            onOpenSettings={() => setShowSettings(true)}
            currentLanguage={currentLanguage}
            onOpenLanguage={() => setShowLanguageModal(true)}
            onOpenUserInfo={() => setShowUserInfoModal(true)}
            onOpenUpgrade={() => setShowUpgradeModal(true)}
            onOpenPrivacy={() => setShowPrivacyModal(true)}
          />
        </div>
        <main className="chat-area">
          {isMobile && (
            <div className="mobile-project-title">
              <button
                className="mobile-sidebar-toggle"
                onClick={() => setSidebarOpen(!sidebarOpen)}
                aria-label="Toggle sidebar"
              >
                <Menu size={20} />
              </button>
              <span className="title-text">{getDisplayTitle()}</span>
            </div>
          )}

          {/* 👉 Updated elegant rate limit banner */}
          {error && (
            <div
              className={`error-banner ${error.startsWith("RATE_LIMIT:") ? "rate-limit-banner" : ""}`}
            >
              <span>
                {error.startsWith("RATE_LIMIT:")
                  ? error.split("RATE_LIMIT:")[1]
                  : error}
              </span>

              {/* Show the Upgrade button ONLY if it's a rate limit error */}
              {error.startsWith("RATE_LIMIT:") && (
                <button
                  onClick={() => setShowUpgradeModal(true)}
                  className="banner-upgrade-btn"
                >
                  <TrendingUp size={16} />
                  Upgrade to Pro
                </button>
              )}
            </div>
          )}

          <ChatBox
            currentChat={currentChat}
            onSendMessage={handleSendMessage}
            loading={loading}
            isStreaming={isStreaming}
            onStopGeneration={handleStopGeneration}
            onExportMarkdown={handleExportAsMarkdown}
            onExportText={handleExportAsText}
            onExportPDF={handleExportAsPDF}
            onEditMessage={handleEditMessage}
            onRegenerateMessage={handleRegenerateMessage}
            // New Props for Plan Features
            availableModels={availableModels}
            selectedModel={selectedModel}
            onModelChange={setSelectedModel}
            onOpenUpgrade={() => setShowUpgradeModal(true)}
          />
        </main>
      </div>
      <SettingsModal
        isOpen={showSettings}
        onClose={() => setShowSettings(false)}
      />
      <LanguageSelector
        isOpen={showLanguageModal}
        onClose={() => setShowLanguageModal(false)}
        currentLanguage={currentLanguage}
        onSelectLanguage={setCurrentLanguage}
      />
      <UserInfoModal
        isOpen={showUserInfoModal}
        onClose={() => setShowUserInfoModal(false)}
        currentLanguage={currentLanguage}
      />
      <UpgradeModal
        isOpen={showUpgradeModal}
        onClose={() => setShowUpgradeModal(false)}
      />
      <PrivacySettingsModal
        isOpen={showPrivacyModal}
        onClose={() => setShowPrivacyModal(false)}
      />
      <DeleteConfirmationModal
        isOpen={showDeleteModal}
        onClose={() => {
          setShowDeleteModal(false);
          setChatToDelete(null);
        }}
        onConfirm={confirmDeleteChat}
        chatTitle={chatToDelete?.title}
      />
    </div>
  );
};

export default ChatDashboard;
