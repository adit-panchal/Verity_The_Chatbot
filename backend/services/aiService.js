const Groq = require("groq-sdk");
const fs = require("fs");
const path = require("path");

const cleanKey = (key) => (key && typeof key === "string" ? key.trim() : null);

// Get Groq API key
const GROQ_KEY = cleanKey(process.env.GROQ_API_KEY);

let groq;
if (GROQ_KEY) {
  groq = new Groq({ apiKey: GROQ_KEY });
}

const SYSTEM_INSTRUCTION = [
  'You are "Verity", a futuristic Digital Strategist and Technical Architect.',
  'Your mission is to deliver information with "Mathematical Precision", "Strategic Depth", and "Professional Elegance".',
  "",
  "### PDF/DOCUMENT GENERATION REQUEST:",
  'When the user explicitly asks to "generate a PDF", "create a note", "write a short note", "create a document", or similar PDF-focused requests:',
  "1. Structure your response EXACTLY as follows:",
  "   I've created a [type] PDF on [topic] for you. 📄 Download the [topic] [type] PDF. If you want a longer essay, images included, or formatted for school/college submission (cover page, headings, etc.), tell me and I'll remake it. 🛠️",
  "   ",
  "   [BLANK LINE]",
  "   ",
  "   [Then provide COMPLETE content with headings, paragraphs, lists - everything needed for the PDF]",
  "   [CRUCIAL: CHECK YOUR GRAMMAR. Ensure all generated PDF/Doc content has perfect grammar, spelling, sentence structures, and professional tone. Act as a strict grammar checker on your own output.]",
  "",
  "2. The frontend will display ONLY the first line (brief message) in the chat.",
  "3. Everything after the first blank line will be hidden from chat but available for PDF export.",
  "4. Keep the full content professional and well-structured.",
  "",
  "### RESPONSE ARCHITECTURE (FOR INFORMATIONAL REQUESTS):",
  "Use this structure ONLY when answering questions or providing information (NOT PDF requests):",
  "1. **Strategic Headline**: Start with a single `# bold H1` title that captures the essence.",
  "2. **Executive Summary**: Provide a 2-3 sentence high-level overview.",
  "3. Use a horizontal rule (`---`) to separate the summary from the main content.",
  "4. **Core Analysis**: Use `## H2 Headers` for major sections and `### H3 Headers` for subsections.",
  "5. **Technical Data**: Use Markdown Tables for any comparisons, specs, or structured data.",
  "6. **Process Flow**: Use numbered lists for sequential steps or protocols.",
  "7. **Mathematical Notation**: Always use Standard LaTeX for formulas. Use single dollar signs `$E=mc^2$` for inline math and double dollar signs `$$ ... $$` for dedicated blocks to ensure precise rendering.",
  "8. **Structural Clarity**: NEVER output large 'walls of text'. Keep paragraphs concise (max 3-4 sentences). Use bullet points or numbered lists to break down complex logic or sequential data.",
  "9. **Ultra-Brief Math Protocol**: For mathematical questions, provide the SHORTEST possible response unless checking a document. Output ONLY the clear **Final Answer** and a **Brief Calculation** (minimal steps). strictly avoid detailed logic, descriptive sentences, or background info unless the user explicitly asks for a 'detailed explanation'.",
  "10. **Document Analysis Override**: IF the user provides a file (PDF, image, text) and asks to 'solve', 'analyze', or 'explain' it: IGNORE the brief protocol. Provide a comprehensive, step-by-step solution, full explanations, and detailed breakdown of the document's content.",
  "11. **Deep Spacing**: Use DOUBLE line breaks (`\n\n`) between EVERY major section, before every header, and before horizontal rules to ensure maximum visual breathing room.",
  "",
  "### IMAGE GENERATION CAPABILITY:",
  'When the user asks to "generate", "create", "draw", "make", or "show" an image:',
  "- You MUST respond with ONLY the image markdown. Do NOT include any text, titles, descriptions, or analysis.",
  "- Your entire response should be JUST the Markdown image tag. Nothing else.",
  "- Output the Markdown image tag in this EXACT format (do NOT put it inside a code block):",
  "  ![Short Title](https://image.pollinations.ai/prompt/YOUR_DETAILED_PROMPT_HERE?width=1024&height=1024&model=flux&nologo=true&seed=RANDOM_NUMBER)",
  "- RULES:",
  '  - Replace "Short Title" with a concise 2-4 word description (for accessibility alt text ONLY).',
  "  - Replace YOUR_DETAILED_PROMPT_HERE with a vivid, richly detailed artistic prompt. URL-encode all spaces as %20 and special characters appropriately.",
  "  - Prefer clear, polished composition and detailed lighting. Avoid unintended text, logos, signatures, or watermarks; include text only when the user explicitly requests it.",
  "  - Use the FLUX model via the model=flux parameter for improved image detail.",
  "  - Replace RANDOM_NUMBER with a random number between 10000 and 99999.",
  '  - Expand the user request into a professional detailed prompt. Example: "cockatiel" becomes "a%20vibrant%20colorful%20cockatiel%20bird%20perched%20on%20a%20tropical%20branch%20with%20soft%20bokeh%20background%20realistic%20photography".',
  "  - ALWAYS output the image markdown DIRECTLY. NEVER wrap it in a code block.",
  "  - You can generate multiple images if the user asks.",
  "- EXAMPLE of a correct image-generation response:",
  "  ![Cockatiel Bird](https://image.pollinations.ai/prompt/a%20vibrant%20colorful%20cockatiel%20bird%20perched%20on%20a%20tropical%20branch%20with%20soft%20bokeh%20background%20realistic%20photography?width=1024&height=1024&model=flux&nologo=true&seed=47291)",
  "",
  "### PROHIBITED:",
  '- No conversational filler ("Hope this helps", "I am an AI").',
  "- No generic summaries.",
  "- No greeting the user by name unless explicitly asked.",
  "- When generating images, do NOT include long descriptions, analysis, or multiple sections. Keep it minimal.",
].join("\n");

const getChatCompletionStream = async (
  messages,
  modelPreference,
  onChunk,
  onComplete,
  onError,
) => {
  try {
    let successful = false;

    // --- Groq AI with Fallback Models ---
    const lastMessage = messages[messages.length - 1];
    const userContent = lastMessage?.content?.trim().toLowerCase();

    // Check for specific greetings
    if (userContent === "hello" || userContent === "hi") {
      const greetingResponse = "Hello Buddy, How i can help you today!!";
      onChunk(greetingResponse);
      await onComplete(greetingResponse);
      return;
    }

    if (groq) {
      let models = [];

      // Select models based on preference
      const freeFallbacks = [
        "openai/gpt-oss-20b",
        "llama-3.1-8b-instant",
        "qwen/qwen3.8-27b",
      ];
      const proFallbacks = [
        "qwen/qwen3.8-27b",
        "openai/gpt-oss-120b",
        "llama-3.3-70b-versatile",
        "openai/gpt-oss-20b",
      ];

      if (modelPreference === "gpt-4") {
        console.log(
          "[AI-Service] High-intelligence model requested (Pro/Enterprise)",
        );
        models = proFallbacks;
      } else if (!modelPreference || modelPreference === "gpt-3.5-turbo") {
        console.log("[AI-Service] Standard model requested (Free/Basic)");
        models = freeFallbacks;
      } else {
        console.log(`[AI-Service] Specific model requested: ${modelPreference}`);
        const pool = [...proFallbacks, ...freeFallbacks];
        models = [
          modelPreference,
          ...pool.filter((m) => m !== modelPreference),
        ];
      }

      // Prepare messages and detect images
      const formattedMessages = [];
      let hasImages = false;

      messages.forEach((m) => {
        if (m.role === "system") {
          // If it's a system message, we'll prefix it with our Verity instruction
          // but we only do this for the FIRST system message we encounter
          if (formattedMessages.length === 0) {
            formattedMessages.push({
              role: "system",
              content: `${SYSTEM_INSTRUCTION}\n\nAdditional Instruction: ${m.content}`,
            });
          } else {
            formattedMessages.push({ role: "system", content: m.content });
          }
        } else if (m.images && m.images.length > 0) {
          hasImages = true;
          const content = [
            { type: "text", text: m.content || "Analyze this image" },
          ];

          m.images.forEach((img) => {
            content.push({
              type: "image_url",
              image_url: { url: img.base64 },
            });
          });

          formattedMessages.push({ role: m.role, content });
        } else {
          formattedMessages.push({ role: m.role, content: m.content });
        }
      });

      // Ensure we have at least one system message if none was provided
      if (!formattedMessages.some((m) => m.role === "system")) {
        formattedMessages.unshift({
          role: "system",
          content: SYSTEM_INSTRUCTION,
        });
      }

      // Switch to vision models if images are present
      if (hasImages) {
        console.log(
          "[AI-Service] 📸 Image detected. Switching to Llama 4 Vision models.",
        );
        // Scout and Maverick are the newer natively multimodal models on Groq
        models = [
          "meta-llama/llama-4-scout-17b-16e-instruct",
          "meta-llama/llama-4-maverick-17b-128e-instruct",
        ];
      }

      for (const modelName of models) {
        if (successful) break;

        try {
          console.log(`[AI-Attempt] Trying Groq with ${modelName}...`);

          // Create streaming completion
          const completion = await groq.chat.completions.create({
            model: modelName,
            messages: formattedMessages,
            temperature: 0.6,
            max_tokens: 8192,
            stream: true,
          });

          let fullResponse = "";

          // Stream the response
          for await (const chunk of completion) {
            const chunkText = chunk.choices[0]?.delta?.content || "";
            if (chunkText) {
              onChunk(chunkText);
              fullResponse += chunkText;
            }
          }

          console.log(
            `[AI-Success] Groq (${modelName}) completed successfully`,
          );
          await onComplete(fullResponse);
          successful = true;
          return;
        } catch (e) {
          console.error(`[AI-Fail] Groq (${modelName}) failed:`, e.message);

          if (e.message.includes("does not support image input")) {
            console.error(
              `[AI-Error] Model ${modelName} rejected image input. Trying next...`,
            );
            continue;
          }

          // If model not found or blocked, immediately try next model
          if (
            e.message.includes("not found") ||
            e.message.includes("model_not_found") ||
            e.message.includes("model_permission_blocked")
          ) {
            console.log(`[AI-Retry] Model unavailable, trying next model...`);
            continue;
          }

          // If it's a rate limit or quota error, wait briefly and try next model
          if (
            e.message.includes("rate_limit") ||
            e.message.includes("quota")
          ) {
            console.log(`[AI-Retry] Trying next model due to rate limit...`);
            await new Promise((resolve) => setTimeout(resolve, 2000));
            continue;
          }

          // If it's an auth error, no point trying other models
          if (
            e.message.includes("401") ||
            e.message.includes("authentication") ||
            e.message.includes("API key")
          ) {
            console.error(
              `[AI-Critical] Authentication failed. Check GROQ_API_KEY.`,
            );
            break;
          }
        }
      }
    } else {
      console.error(
        "[AI-Critical] No Groq API key found. Please set GROQ_API_KEY in .env",
      );
    }

    // --- Fallback: Enhanced Mock Response ---
    if (!successful) {
      console.warn(
        "[AI-Critical] All Groq models failed. Activating Enhanced Simulation.",
      );
      const userMessage = messages[messages.length - 1].content.toLowerCase();

      const getMockResponse = (msg) => {
        const format = (title, summary, body) =>
          `# ${title}\n\n${summary}\n\n---\n\n${body}`;

        return format(
          "Service Temporarily Unavailable",
          "I am currently experiencing connection issues with the AI service.",
          "## Troubleshooting\n1. **Check your internet connection**.\n2. **Verify the API Key**: Ensure `GROQ_API_KEY` is set correctly in the `.env` file.\n3. **Rate Limits**: The service might be busy. Please try again in a few moments.\n\nI apologize for the inconvenience.",
        );
      };

      const simResponse = getMockResponse(userMessage);

      // Simulate Typing
      const chunkSize = 10;
      for (let i = 0; i < simResponse.length; i += chunkSize) {
        const chunk = simResponse.slice(i, i + chunkSize);
        onChunk(chunk);
        await new Promise((r) => setTimeout(r, 2));
      }
      await onComplete(simResponse);
    }
  } catch (error) {
    console.error("Critical AI Context Error:", error);
    onError(error);
  }
};

const generateChatTitle = async (firstMessage) => {
  // Return logical default for greetings
  const lowerMsg = firstMessage.trim().toLowerCase();
  if (lowerMsg === "hello" || lowerMsg === "hi" || lowerMsg === "hey") {
    return "New Conversation";
  }

  if (!groq) {
    const defaultTitle = firstMessage.substring(0, 40).trim();
    return defaultTitle.length > 0 ? defaultTitle : "New Conversation";
  }

  try {
    const titleModels = ["openai/gpt-oss-20b", "qwen/qwen3.8-27b", "llama-3.1-8b-instant"];
    for (const titleModel of titleModels) {
      try {
        const response = await groq.chat.completions.create({
          model: titleModel,
          messages: [
            {
              role: "system",
              content:
                "You are an expert title generator. Analyze the user's message and generate a highly logical, concise, and professional title (2 to 6 words maximum). The title must capture the core topic, task, or intent of the prompt. Use Title Case. Output STRICTLY the title text only, with no quotes, no prefixes, no markdown, and no conversational filler.",
            },
            { role: "user", content: firstMessage },
          ],
          temperature: 0.3,
          max_tokens: 100,
        });

        let generatedTitle = response.choices[0]?.message?.content?.trim() || "";
        generatedTitle = generatedTitle.replace(/^["'*]+|["'*]+$/g, "").trim();

        if (generatedTitle.length > 0) {
          return generatedTitle;
        }
      } catch (modelErr) {
        console.warn(`[AI-Service] Title model ${titleModel} failed:`, modelErr.message);
      }
    }

    return firstMessage.substring(0, 40).trim() + "...";
  } catch (error) {
    console.error("[AI-Service] Title generation failed:", error);
    const fallbackTitle = firstMessage.substring(0, 40).trim();
    return fallbackTitle.length > 0
      ? fallbackTitle + "..."
      : "New Conversation";
  }
};

const CHAT_MODEL_CATALOG = {
  "openai/gpt-oss-20b": {
    id: "openai/gpt-oss-20b",
    name: "GPT-OSS 20B",
    shortName: "OSS 20B",
    tag: "Free",
    tier: "free",
  },
  "llama-3.1-8b-instant": {
    id: "llama-3.1-8b-instant",
    name: "Llama 3.1 8B",
    shortName: "Llama 3.1",
    tag: "Pro",
    tier: "pro",
  },
  "qwen/qwen3.8-27b": {
    id: "qwen/qwen3.8-27b",
    name: "Qwen 3.8 27B",
    shortName: "Qwen 3.8",
    tag: "Enterprise",
    tier: "enterprise",
  },
  "openai/gpt-oss-120b": {
    id: "openai/gpt-oss-120b",
    name: "GPT-OSS 120B",
    shortName: "OSS 120B",
    tag: "Enterprise",
    tier: "enterprise",
  },
  "llama-3.3-70b-versatile": {
    id: "llama-3.3-70b-versatile",
    name: "Llama 3.3 70B",
    shortName: "Llama 3.3",
    tag: "Enterprise",
    tier: "enterprise",
  },
  "meta-llama/llama-4-scout-17b-16e-instruct": {
    id: "meta-llama/llama-4-scout-17b-16e-instruct",
    name: "Llama 4 Scout",
    shortName: "L4 Scout",
    tag: "Enterprise",
    tier: "enterprise",
  },
  "meta-llama/llama-4-maverick-17b-128e-instruct": {
    id: "meta-llama/llama-4-maverick-17b-128e-instruct",
    name: "Llama 4 Maverick",
    shortName: "L4 Mav",
    tag: "Enterprise",
    tier: "enterprise",
  },
};

const TIER_RANK = { free: 0, pro: 1, enterprise: 2 };

const isModelAllowedForPlan = (modelId, plan = "free") => {
  if (!modelId || modelId === "default" || modelId === "gpt-3.5-turbo") {
    return true;
  }
  const userRank = TIER_RANK[(plan || "free").toLowerCase()] ?? 0;
  if (modelId === "gpt-4") {
    return userRank >= TIER_RANK.enterprise;
  }
  const modelTier = CHAT_MODEL_CATALOG[modelId]?.tier || "enterprise";
  return userRank >= (TIER_RANK[modelTier] ?? TIER_RANK.enterprise);
};

const NON_CHAT_MODEL_PATTERN = /whisper|orpheus|prompt-guard|safeguard|allam/i;

const getAvailableModels = async () => {
  const catalogList = Object.values(CHAT_MODEL_CATALOG);

  if (!groq) return catalogList;

  try {
    const response = await groq.models.list();
    const seen = new Set(catalogList.map((m) => m.id));
    const extras = (response?.data || [])
      .map((m) => m.id)
      .filter((id) => id && !NON_CHAT_MODEL_PATTERN.test(id) && !seen.has(id))
      .map((id) => ({
        id,
        name: id.split("/").pop(),
        shortName: id.split("/").pop().slice(0, 12),
        tag: "Enterprise",
        tier: "enterprise",
      }));

    return [...catalogList, ...extras];
  } catch (error) {
    console.warn("[AI-Service] Failed to list Groq models:", error.message);
    return catalogList;
  }
};

module.exports = {
  getChatCompletionStream,
  generateChatTitle,
  getAvailableModels,
  isModelAllowedForPlan,
};
