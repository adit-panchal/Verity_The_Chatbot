const supabase = require("../config/supabase");
const { generateBackupCode, hashBackupCode } = require("../utils/otpGenerator");

const TwoFactor = {
  findOne: async (query = {}) => {
    try {
      const normalized = { ...query };
      if (normalized.user !== undefined) {
        normalized.user_id = normalized.user;
        delete normalized.user;
      }

      const { data, error } = await supabase
        .from("two_factor")
        .select("*")
        .match(normalized)
        .single();

      if (error && error.code !== "PGRST116") throw error;
      return data || null;
    } catch (error) {
      console.error("[TwoFactor] Error in findOne:", error);
      throw error;
    }
  },

  create: async (data) => {
    try {
      const payload = {
        user_id: data.user_id || data.user,
        method: data.method || "none",
        backup_codes: data.backup_codes || [],
        email_otp: data.email_otp || null,
        failed_attempts: data.failed_attempts || 0,
        locked_until: data.locked_until || null,
        trusted_devices: data.trusted_devices || [],
        last_verified: data.last_verified || null,
        updated_at: new Date().toISOString(),
      };

      const { data: result, error } = await supabase
        .from("two_factor")
        .insert([payload])
        .select()
        .single();

      if (error) throw error;
      return result;
    } catch (error) {
      console.error("[TwoFactor] Error in create:", error);
      throw error;
    }
  },

  updateOne: async (query, updateData) => {
    try {
      const normalized = { ...query };
      if (normalized.user !== undefined) {
        normalized.user_id = normalized.user;
        delete normalized.user;
      }

      const { data, error } = await supabase
        .from("two_factor")
        .update({ ...updateData, updated_at: new Date().toISOString() })
        .match(normalized)
        .select()
        .single();

      if (error) throw error;
      return data;
    } catch (error) {
      console.error("[TwoFactor] Error in updateOne:", error);
      throw error;
    }
  },

  generateBackupCodesList: (count = 10) => {
    const plainCodes = [];
    const storedCodes = [];
    for (let i = 0; i < count; i++) {
      const plain = generateBackupCode();
      plainCodes.push(plain);
      storedCodes.push({ code: hashBackupCode(plain), used: false });
    }
    return { plainCodes, storedCodes };
  },

  isLocked: (record) => {
    return !!(record?.locked_until && new Date(record.locked_until) > new Date());
  },

  isDeviceTrusted: (record, deviceId) => {
    const devices = Array.isArray(record?.trusted_devices) ? record.trusted_devices : [];
    const now = Date.now();
    return devices.some(
      (d) => d.deviceId === deviceId && new Date(d.trustedUntil).getTime() > now
    );
  },

  verifyAndConsumeBackupCode: async (record, code) => {
    const hashed = hashBackupCode(String(code).trim().toUpperCase());
    const codes = Array.isArray(record?.backup_codes) ? [...record.backup_codes] : [];
    const idx = codes.findIndex((bc) => !bc.used && bc.code === hashed);
    if (idx === -1) return false;
    codes[idx] = { ...codes[idx], used: true };
    await TwoFactor.updateOne({ id: record.id }, {
      backup_codes: codes,
      failed_attempts: 0,
      locked_until: null,
      last_verified: new Date().toISOString(),
    });
    return true;
  },

  incrementFailedAttempts: async (record) => {
    const nextAttempts = (record.failed_attempts || 0) + 1;
    const lockedUntil =
      nextAttempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null;
    return TwoFactor.updateOne({ id: record.id }, {
      failed_attempts: nextAttempts,
      locked_until: lockedUntil,
    });
  },
};

module.exports = TwoFactor;
