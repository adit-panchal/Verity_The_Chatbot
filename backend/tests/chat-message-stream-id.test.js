const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

test("new user-message stream event includes its persisted chat and message IDs", async () => {
  const chat = { id: "chat-1", user_id: null, settings: {}, messages: [] };
  const savedMessages = [];
  const Chat = {
    findById: async () => ({ ...chat }),
    getMessages: async () => [],
    addMessage: async (chatId, message) => {
      const savedMessage = {
        ...message,
        id: `message-${savedMessages.length + 1}`,
        chat_id: chatId,
      };
      savedMessages.push(savedMessage);
      return savedMessage;
    },
  };
  const mocks = {
    "../models/Chat": Chat,
    "../config/multer": { uploadsDir: "" },
    "../services/aiService": {
      getChatCompletionStream: async (
        messages,
        model,
        onChunk,
        onComplete,
      ) => {
        onChunk("Answer");
        await onComplete("Answer");
      },
      generateChatTitle: async () => "Title",
      getAvailableModels: async () => [],
      isModelAllowedForPlan: () => true,
    },
    "../services/searchService": {
      webSearch: async () => [],
      formatSearchResults: () => "",
    },
    "../services/contextService": {
      buildConversationContext: (messages) => messages,
      prepareMessagesForAPI: (messages) => messages,
    },
    "pdf-parse": () => "",
    mammoth: {},
  };
  const controllerPath = require.resolve("../controllers/chatController");
  const existingController = require.cache[controllerPath];
  const originalLoad = Module._load;
  const chunks = [];
  const response = {
    writable: true,
    writableEnded: false,
    setHeader() {},
    flushHeaders() {
      this.headersSent = true;
    },
    write(chunk) {
      chunks.push(chunk);
    },
    end() {
      this.writableEnded = true;
    },
    status() {
      return this;
    },
    json() {},
  };

  Module._load = function (request, parent, isMain) {
    if (parent?.filename === controllerPath && mocks[request]) {
      return mocks[request];
    }
    return originalLoad.call(this, request, parent, isMain);
  };

  try {
    delete require.cache[controllerPath];
    const { sendMessage } = require(controllerPath);
    await sendMessage(
      {
        body: { chatId: "chat-1", message: "Hello" },
        files: [],
        on() {},
      },
      response,
    );
  } finally {
    Module._load = originalLoad;
    delete require.cache[controllerPath];
    if (existingController) require.cache[controllerPath] = existingController;
  }

  const events = chunks
    .flatMap((chunk) => chunk.split("\n\n"))
    .filter((chunk) => chunk.startsWith("data: "))
    .map((chunk) => JSON.parse(chunk.slice(6)));

  assert.deepEqual(events[0], { chatId: "chat-1", type: "start" });
  assert.deepEqual(events[1], {
    chatId: "chat-1",
    messageId: "message-1",
    type: "user_message",
  });
});
