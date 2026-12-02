const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

const makeSupabase = (rows) => ({
  from: () => {
    let action = "select";
    let filters = {};
    let inFilter = null;
    let updates = {};

    const matches = (row) =>
      Object.entries(filters).every(([key, value]) => row[key] === value) &&
      (!inFilter || inFilter.values.includes(row[inFilter.key]));

    const execute = () => {
      if (action === "delete") {
        for (let index = rows.length - 1; index >= 0; index -= 1) {
          if (matches(rows[index])) rows.splice(index, 1);
        }
        return { error: null };
      }

      const row = rows.find(matches);
      if (action === "update" && row) Object.assign(row, updates);
      return { data: row ? { ...row } : null, error: null };
    };

    const query = {
      select: () => query,
      eq: (key, value) => {
        filters[key] = value;
        return query;
      },
      in: (key, values) => {
        inFilter = { key, values };
        return query;
      },
      update: (values) => {
        action = "update";
        updates = values;
        return query;
      },
      delete: () => {
        action = "delete";
        return query;
      },
      maybeSingle: async () => execute(),
      single: async () => execute(),
      then: (resolve, reject) => Promise.resolve(execute()).then(resolve, reject),
    };

    return query;
  },
});

test("editing a user message updates it and deletes all following messages", async () => {
  const rows = [
    {
      id: "before",
      chat_id: "chat-1",
      role: "user",
      content: "Earlier prompt",
    },
    {
      id: "edited",
      chat_id: "chat-1",
      role: "user",
      content: "Old prompt",
      attachments: [{ filename: "notes.txt" }],
      extracted_text: "Saved attachment context",
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    },
    {
      id: "old-answer",
      chat_id: "chat-1",
      role: "assistant",
      content: "Old answer",
    },
    {
      id: "later-prompt",
      chat_id: "chat-1",
      role: "user",
      content: "Later prompt",
    },
  ];
  const supabasePath = require.resolve("../config/supabase");
  const supabaseModule = new Module(supabasePath);
  supabaseModule.filename = supabasePath;
  supabaseModule.loaded = true;
  supabaseModule.exports = makeSupabase(rows);
  require.cache[supabasePath] = supabaseModule;

  const Chat = require("../models/Chat");
  const updatedMessage = await Chat.updateMessageAndDeleteFollowing(
    "chat-1",
    "edited",
    "Updated prompt",
    ["old-answer", "later-prompt"],
  );

  assert.equal(updatedMessage.content, "Updated prompt");
  assert.equal(updatedMessage.extractedText, "Saved attachment context");
  assert.deepEqual(rows.map((row) => row.id), ["before", "edited"]);
});
