import { useState, useEffect, useLayoutEffect, useRef } from "react";
import {
  Sparkles,
  ArrowDown,
  Square,
  Plus,
  ArrowUp,
  X,
  Image as ImageIcon,
  File as FileIcon,
  Zap,
  Lock,
  ChevronUp,
  Wand2,
} from "lucide-react";
import Message from "./Message";
import Loader from "./Loader";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import "../styles/ChatBox.css";
import "../styles/CompactSelector.css";

const ChatBox = ({
  currentChat,
  onSendMessage,
  loading,
  isStreaming,
  onStopGeneration,
  onExportMarkdown,
  onExportText,
  onExportPDF,
  onEditMessage,
  onRegenerateMessage,
  availableModels = [],
  selectedModel = "openai/gpt-oss-20b",
  onModelChange,
  onOpenUpgrade,
}) => {
  const { user, activePlan } = useAuth();
  const { t } = useLanguage();
  const [input, setInput] = useState("");
  const [showScrollBtn, setShowScrollBtn] = useState(false);
  const [attachedFiles, setAttachedFiles] = useState([]);
  const [showFileMenu, setShowFileMenu] = useState(false);
  const [showModelMenu, setShowModelMenu] = useState(false);
  const messagesEndRef = useRef(null);
  const containerRef = useRef(null);
  const textareaRef = useRef(null);
  const fileInputRef = useRef(null);

  const isNearBottomRef = useRef(true);
  const lastChatIdRef = useRef(null);
  const prevEffectChatIdRef = useRef(null);
  const prevEffectMessageCountRef = useRef(0);

  const chatId = currentChat?._id || currentChat?.id || null;
  const lastMessageContent =
    currentChat?.messages?.[currentChat.messages.length - 1]?.content;
  const messageCount = currentChat?.messages?.length || 0;

  // Jump immediately to the end of the chat when opening/switching chats
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (chatId !== lastChatIdRef.current) {
      lastChatIdRef.current = chatId;
      if (container && messageCount > 0) {
        container.scrollTop = container.scrollHeight;
        isNearBottomRef.current = true;
      }
    }
  }, [chatId, messageCount]);

  // Keep view pinned to bottom while streaming or when new messages arrive in the same chat
  useEffect(() => {
    const container = containerRef.current;
    if (!container || messageCount === 0) {
      prevEffectChatIdRef.current = chatId;
      prevEffectMessageCountRef.current = messageCount;
      return;
    }

    const isChatSwitch = prevEffectChatIdRef.current !== chatId;
    const isInitialLoad = prevEffectMessageCountRef.current === 0;
    prevEffectChatIdRef.current = chatId;
    prevEffectMessageCountRef.current = messageCount;

    if (isChatSwitch || isInitialLoad) {
      container.scrollTop = container.scrollHeight;
      isNearBottomRef.current = true;
      return;
    }

    if (isStreaming) {
      if (isNearBottomRef.current) {
        container.scrollTop = container.scrollHeight;
      }
    } else if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [chatId, messageCount, lastMessageContent, isStreaming]);

  // Standard scroll for manual triggers (New chat, etc)
  const scrollToBottom = (behavior = "smooth") => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior });
    }
  };

  // Auto-resize textarea
  const autoResizeTextarea = () => {
    const textarea = textareaRef.current;
    if (textarea) {
      textarea.style.height = "auto";
      textarea.style.height = Math.min(textarea.scrollHeight, 180) + "px";
    }
  };

  useEffect(() => {
    autoResizeTextarea();
  }, [input]);

  const handleScroll = (e) => {
    const { scrollTop, scrollHeight, clientHeight } = e.target;
    const distanceFromBottom = scrollHeight - scrollTop - clientHeight;
    isNearBottomRef.current = distanceFromBottom < 300;
    setShowScrollBtn(!isNearBottomRef.current);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if ((input.trim() || attachedFiles.length > 0) && !loading) {
      onSendMessage(input, false, attachedFiles);
      setInput("");
      setAttachedFiles([]);
    }
  };

  // Auto-resize input
  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      handleSubmit(e);
    }
  };

  const handleFileSelect = (e) => {
    const files = Array.from(e.target.files || []);
    setAttachedFiles([...attachedFiles, ...files]);
    if (fileInputRef.current) fileInputRef.current.value = "";
    setShowFileMenu(false);
  };

  const handlePaste = (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;

    const newFiles = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.kind === "file") {
        const file = item.getAsFile();
        if (file) {
          newFiles.push(file);
        }
      }
    }

    if (newFiles.length > 0) {
      e.preventDefault();
      setAttachedFiles((prev) => [...prev, ...newFiles]);
    }
  };

  const removeAttachedFile = (index) => {
    setAttachedFiles(attachedFiles.filter((_, i) => i !== index));
  };

  const getFileIcon = (file) => {
    if (file.type.startsWith("image/")) {
      return <ImageIcon size={16} />;
    }
    return <FileIcon size={16} />;
  };

  const getFilePreview = (file) => {
    if (file.type.startsWith("image/")) {
      return URL.createObjectURL(file);
    }
    return null;
  };

  return (
    <div className="chat-box glass">
      <div
        className="messages-container"
        ref={containerRef}
        onScroll={handleScroll}
      >
        {currentChat ? (
          <div key={chatId || "active"} className="messages-list fade-in">
            {currentChat?.messages?.map((msg, index) => (
              <Message
                key={index}
                role={msg.role}
                content={msg.content}
                streaming={msg.streaming}
                status={msg.status}
                messageIndex={index}
                totalMessages={currentChat.messages?.length || 0}
                onEdit={onEditMessage}
                onRegenerate={onRegenerateMessage}
                onExportMarkdown={onExportMarkdown}
                onExportText={onExportText}
                onExportPDF={onExportPDF}
                attachments={msg.attachments}
              />
            ))}
            {loading &&
              !isStreaming &&
              currentChat?.messages?.[currentChat.messages.length - 1]?.role !==
                "assistant" && <Loader />}
          </div>
        ) : (
          <div className="welcome-screen">
            <div className="welcome-content fade-in">
              <div className="ai-icon-large">
                <Sparkles size={48} />
              </div>
              <h1>
                {t("welcomeMessage").replace(
                  "{name}",
                  user?.nickname || user?.name?.split(" ")[0] || "",
                )}
              </h1>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {showScrollBtn && (
        <button
          className="scroll-bottom-btn fade-in"
          onClick={() => scrollToBottom("smooth")}
        >
          <ArrowDown size={18} />
        </button>
      )}

      {currentChat && currentChat.messages?.length > 0 && (
        <div className="export-area"></div>
      )}

      <div className="input-area">
        <form onSubmit={handleSubmit} className="input-container">
          {attachedFiles.length > 0 && (
            <div className="attached-files">
              <div className="attached-files-grid">
                {attachedFiles.map((file, index) => {
                  const preview = getFilePreview(file);
                  return (
                    <div key={index} className="attached-file">
                      {preview ? (
                        <img
                          src={preview}
                          alt={file.name}
                          className="file-preview-img"
                        />
                      ) : (
                        <div className="file-preview-icon">
                          {getFileIcon(file)}
                        </div>
                      )}
                      <div className="file-info">
                        <span className="file-name">{file.name}</span>
                        <span className="file-size">
                          {(file.size / 1024).toFixed(1)} KB
                        </span>
                      </div>
                      <button
                        type="button"
                        className="remove-file-btn"
                        onClick={() => removeAttachedFile(index)}
                      >
                        <X size={16} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          <textarea
            ref={textareaRef}
            rows="1"
            placeholder={t("inputPlaceholder")}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            disabled={loading}
          />
          <div className="input-footer">
            <div className="input-actions-left">
              <div className="file-menu-wrapper">
                <button
                  type="button"
                  className={`input-action-btn ${!activePlan || activePlan.id === "free" ? "disabled" : ""}`}
                  title={
                    !activePlan || activePlan.id === "free"
                      ? "Upgrade to allow uploads"
                      : t("uploadFiles")
                  }
                  onClick={() => {
                    if (!activePlan || activePlan.id === "free") {
                      onOpenUpgrade && onOpenUpgrade();
                    } else {
                      setShowFileMenu(!showFileMenu);
                    }
                  }}
                >
                  <Plus size={20} />
                </button>
                {showFileMenu && (
                  <div className="file-menu-card">
                    <button
                      type="button"
                      className="file-menu-option"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <ImageIcon size={20} />
                      <div className="file-menu-text">
                        <span className="file-menu-title">
                          {t("uploadFiles")}
                        </span>
                        <span className="file-menu-subtitle">
                          {t("uploadDevice")}
                        </span>
                      </div>
                    </button>
                  </div>
                )}
              </div>
              <button
                type="button"
                className="input-action-btn"
                title="Generate Image"
                onClick={() => {
                  setInput("/image ");
                  textareaRef.current?.focus();
                }}
              >
                <Wand2 size={20} />
              </button>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                onChange={handleFileSelect}
                style={{ display: "none" }}
              />
            </div>
            <div className="input-actions-right">
              <div className="model-selector-compact">
                <button
                  type="button"
                  className="model-toggle-btn"
                  onClick={() => setShowModelMenu(!showModelMenu)}
                  title="Change Model"
                >
                  <span className="current-model-name">
                    {availableModels.find((m) => m.id === selectedModel)
                      ?.shortName || selectedModel}
                  </span>
                  <ChevronUp
                    size={14}
                    className={`model-chevron ${showModelMenu ? "open" : ""}`}
                  />
                </button>

                {showModelMenu && (
                  <div className="model-dropdown-menu">
                    {availableModels.map((modelItem) => {
                      const tierRank = { free: 0, pro: 1, enterprise: 2 };
                      const userRank = tierRank[activePlan?.id || "free"] ?? 0;
                      const modelRank = tierRank[modelItem.tier] ?? 2;
                      const isLocked = modelRank > userRank;
                      const isActive = selectedModel === modelItem.id;

                      return (
                        <button
                          key={modelItem.id}
                          type="button"
                          className={`model-menu-item ${isActive ? "active" : ""}`}
                          onClick={() => {
                            if (isLocked) {
                              onOpenUpgrade && onOpenUpgrade();
                            } else {
                              onModelChange && onModelChange(modelItem.id);
                            }
                            setShowModelMenu(false);
                          }}
                        >
                          <div className="model-item-left">
                            {modelItem.tier === "free" ? (
                              <Sparkles size={14} />
                            ) : (
                              <Zap size={14} />
                            )}
                            {modelItem.name}
                          </div>
                          {isLocked ? (
                            <span style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                              <span className="model-tag">{modelItem.tag}</span>
                              <Lock size={12} className="lock-icon-menu" />
                            </span>
                          ) : (
                            <span className="model-tag">{modelItem.tag}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
              {isStreaming ? (
                <button
                  type="button"
                  className="stop-btn"
                  onClick={onStopGeneration}
                >
                  <Square size={20} fill="currentColor" />
                </button>
              ) : (
                <button
                  type="submit"
                  className="send-btn"
                  disabled={
                    (!input.trim() && attachedFiles.length === 0) || loading
                  }
                >
                  <ArrowUp size={20} />
                </button>
              )}
            </div>
          </div>
        </form>
        <p className="ai-disclaimer">{t("aiDisclaimer")}</p>
      </div>
    </div>
  );
};

export default ChatBox;
