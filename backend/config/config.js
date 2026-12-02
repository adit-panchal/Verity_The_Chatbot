require('dotenv').config();

module.exports = {
  port: process.env.PORT || 5005,
  supabaseUrl: process.env.SUPABASE_URL,
  jwtSecret: process.env.JWT_SECRET,
  openAIApiKey: process.env.OPENAI_API_KEY,
};
