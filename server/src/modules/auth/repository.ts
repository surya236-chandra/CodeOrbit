import mongoose from 'mongoose';
import {
  type EmailTokenDoc,
  EmailTokenModel,
  type EmailTokenType,
  type SessionDoc,
  SessionModel,
  SettingsModel,
  type UserDoc,
  UserModel,
  type UserStatus
} from './model.js';

export class AuthRepository {
  async findUserByEmail(email: string, includePassword = false): Promise<UserDoc | null> {
    const query = UserModel.findOne({ email: email.toLowerCase() });
    if (includePassword) {
      query.select('+passwordHash');
    }
    return query.exec();
  }

  async findUserById(userId: string): Promise<UserDoc | null> {
    if (!mongoose.isValidObjectId(userId)) return null;
    return UserModel.findById(userId).exec();
  }

  async getUserStatus(userId: string): Promise<UserStatus | null> {
    if (!mongoose.isValidObjectId(userId)) return null;
    const doc = await UserModel.findById(userId).select('status').lean().exec();
    return doc ? doc.status : null;
  }

  async createUserWithSettings(input: {
    name: string;
    email: string;
    emailCanonical: string;
    passwordHash: string;
    timezone: string;
  }): Promise<UserDoc> {
    const user = await UserModel.create({
      name: input.name,
      email: input.email,
      emailCanonical: input.emailCanonical,
      passwordHash: input.passwordHash,
      timezone: input.timezone,
      role: 'user',
      emailVerified: false,
      status: 'active'
    });
    await SettingsModel.create({ userId: user._id });
    return user;
  }

  async markEmailVerified(userId: string): Promise<void> {
    await UserModel.updateOne({ _id: userId }, { $set: { emailVerified: true } }).exec();
  }

  async updatePasswordHash(userId: string, passwordHash: string): Promise<void> {
    await UserModel.updateOne({ _id: userId }, { $set: { passwordHash } }).exec();
  }

  async createEmailToken(input: {
    userId: string;
    type: EmailTokenType;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<EmailTokenDoc> {
    return EmailTokenModel.create({
      userId: new mongoose.Types.ObjectId(input.userId),
      type: input.type,
      tokenHash: input.tokenHash,
      expiresAt: input.expiresAt,
      usedAt: null
    });
  }

  async invalidateUnusedEmailTokens(userId: string, type: EmailTokenType): Promise<void> {
    await EmailTokenModel.updateMany(
      { userId: new mongoose.Types.ObjectId(userId), type, usedAt: null },
      { $set: { usedAt: new Date() } }
    ).exec();
  }

  /**
   * Atomically consumes a single-use token (prevents replay / race conditions — EC-056).
   */
  async consumeEmailToken(tokenHash: string, type: EmailTokenType): Promise<EmailTokenDoc | null> {
    const now = new Date();
    return EmailTokenModel.findOneAndUpdate(
      {
        tokenHash,
        type,
        usedAt: null,
        expiresAt: { $gt: now }
      },
      { $set: { usedAt: now } },
      { returnDocument: 'after' }
    ).exec();
  }

  async createSession(input: {
    userId: string;
    tokenHash: string;
    family: string;
    userAgent: string;
    ip: string;
    expiresAt: Date;
  }): Promise<SessionDoc> {
    return SessionModel.create({
      userId: new mongoose.Types.ObjectId(input.userId),
      tokenHash: input.tokenHash,
      family: input.family,
      userAgent: input.userAgent,
      ip: input.ip,
      expiresAt: input.expiresAt,
      revokedAt: null,
      rotatedAt: null,
      replacedBySessionId: null
    });
  }

  async findSessionByTokenHash(tokenHash: string): Promise<SessionDoc | null> {
    return SessionModel.findOne({ tokenHash }).exec();
  }

  async findSessionById(sessionId: string): Promise<SessionDoc | null> {
    if (!mongoose.isValidObjectId(sessionId)) return null;
    return SessionModel.findById(sessionId).exec();
  }

  async isSessionActive(sessionId: string): Promise<boolean> {
    if (!mongoose.isValidObjectId(sessionId)) return false;
    const now = new Date();
    const doc = await SessionModel.findOne({
      _id: sessionId,
      revokedAt: null,
      expiresAt: { $gt: now }
    })
      .select('_id')
      .lean()
      .exec();
    return Boolean(doc);
  }

  /**
   * Atomically marks a live session as rotated to `nextSessionId`. Returns null if already rotated/revoked.
   */
  async markSessionRotated(sessionId: string, nextSessionId: string): Promise<SessionDoc | null> {
    return SessionModel.findOneAndUpdate(
      {
        _id: sessionId,
        revokedAt: null,
        rotatedAt: null
      },
      {
        $set: {
          rotatedAt: new Date(),
          replacedBySessionId: new mongoose.Types.ObjectId(nextSessionId)
        }
      },
      { returnDocument: 'after' }
    ).exec();
  }

  async revokeSessionByIdAndOwner(sessionId: string, userId: string): Promise<boolean> {
    if (!mongoose.isValidObjectId(sessionId) || !mongoose.isValidObjectId(userId)) return false;
    const res = await SessionModel.updateOne(
      {
        _id: new mongoose.Types.ObjectId(sessionId),
        userId: new mongoose.Types.ObjectId(userId),
        revokedAt: null
      },
      { $set: { revokedAt: new Date() } }
    ).exec();
    return res.modifiedCount > 0;
  }

  async revokeSessionFamily(family: string): Promise<number> {
    const res = await SessionModel.updateMany(
      { family, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    ).exec();
    return res.modifiedCount;
  }

  async revokeAllUserSessions(userId: string): Promise<number> {
    const res = await SessionModel.updateMany(
      { userId: new mongoose.Types.ObjectId(userId), revokedAt: null },
      { $set: { revokedAt: new Date() } }
    ).exec();
    return res.modifiedCount;
  }

  async listActiveSessions(userId: string): Promise<SessionDoc[]> {
    const now = new Date();
    return SessionModel.find({
      userId: new mongoose.Types.ObjectId(userId),
      revokedAt: null,
      rotatedAt: null,
      expiresAt: { $gt: now }
    })
      .sort({ createdAt: -1 })
      .exec();
  }

  async listUsersPaginated(input: {
    page: number;
    limit: number;
    status?: UserStatus;
    search?: string;
  }): Promise<{ users: UserDoc[]; total: number }> {
    const filter: Record<string, unknown> = {};
    if (input.status) {
      filter.status = input.status;
    }
    if (input.search && input.search.trim().length > 0) {
      const escaped = input.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { email: { $regex: escaped, $options: 'i' } },
        { name: { $regex: escaped, $options: 'i' } }
      ];
    }
    const skip = (input.page - 1) * input.limit;
    const [users, total] = await Promise.all([
      UserModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(input.limit).exec(),
      UserModel.countDocuments(filter).exec()
    ]);
    return { users, total };
  }

  async countActiveAdmins(): Promise<number> {
    return UserModel.countDocuments({ role: 'admin', status: 'active' }).exec();
  }

  async updateUserStatus(
    userId: string,
    status: UserStatus,
    deletedAt: Date | null = null
  ): Promise<UserDoc | null> {
    if (!mongoose.isValidObjectId(userId)) return null;
    return UserModel.findByIdAndUpdate(
      userId,
      { $set: { status, deletedAt } },
      { returnDocument: 'after' }
    ).exec();
  }

  async updateUserRole(userId: string, role: 'user' | 'admin'): Promise<UserDoc | null> {
    if (!mongoose.isValidObjectId(userId)) return null;
    return UserModel.findByIdAndUpdate(
      userId,
      { $set: { role } },
      { returnDocument: 'after' }
    ).exec();
  }

  async updateUserProfile(
    userId: string,
    patch: { name?: string; timezone?: string }
  ): Promise<UserDoc | null> {
    if (!mongoose.isValidObjectId(userId)) return null;
    const update: Record<string, unknown> = {};
    if (patch.name !== undefined) update.name = patch.name;
    if (patch.timezone !== undefined) update.timezone = patch.timezone;
    return UserModel.findByIdAndUpdate(
      userId,
      { $set: update },
      { returnDocument: 'after' }
    ).exec();
  }

  async getOrCreateSettings(userId: string) {
    const oid = new mongoose.Types.ObjectId(userId);
    const existing = await SettingsModel.findOne({ userId: oid }).exec();
    if (existing) return existing;
    return SettingsModel.create({ userId: oid });
  }

  async updateSettings(
    userId: string,
    patch: {
      theme?: 'dark' | 'light';
      aiConsent?: boolean;
      editorPreferences?: {
        fontSize?: number;
        tabSize?: number;
        wordWrap?: 'on' | 'off';
        minimap?: boolean;
      };
    }
  ) {
    const current = await this.getOrCreateSettings(userId);
    if (patch.theme !== undefined) current.theme = patch.theme;
    if (patch.aiConsent !== undefined) current.aiConsent = patch.aiConsent;
    if (patch.editorPreferences) {
      if (patch.editorPreferences.fontSize !== undefined) {
        current.editorPreferences.fontSize = patch.editorPreferences.fontSize;
      }
      if (patch.editorPreferences.tabSize !== undefined) {
        current.editorPreferences.tabSize = patch.editorPreferences.tabSize;
      }
      if (patch.editorPreferences.wordWrap !== undefined) {
        current.editorPreferences.wordWrap = patch.editorPreferences.wordWrap;
      }
      if (patch.editorPreferences.minimap !== undefined) {
        current.editorPreferences.minimap = patch.editorPreferences.minimap;
      }
    }
    await current.save();
    return current;
  }

  async findUsersDueForPurge(cutoffDate: Date): Promise<UserDoc[]> {
    return UserModel.find({
      status: 'deleted',
      deletedAt: { $ne: null, $lte: cutoffDate }
    }).exec();
  }

  async purgeAuthRecordsForUser(
    userId: string
  ): Promise<{ deletedSessions: number; userDeleted: boolean }> {
    const oid = new mongoose.Types.ObjectId(userId);
    const [sessionsRes] = await Promise.all([
      SessionModel.deleteMany({ userId: oid }).exec(),
      EmailTokenModel.deleteMany({ userId: oid }).exec(),
      SettingsModel.deleteMany({ userId: oid }).exec()
    ]);
    const userRes = await UserModel.deleteOne({ _id: oid }).exec();
    return {
      deletedSessions: sessionsRes.deletedCount ?? 0,
      userDeleted: (userRes.deletedCount ?? 0) > 0
    };
  }

  async upsertCliAdminUser(input: {
    name: string;
    email: string;
    emailCanonical: string;
    passwordHash?: string;
  }): Promise<{ user: UserDoc; created: boolean }> {
    const existing = await UserModel.findOne({ email: input.email.toLowerCase() }).exec();
    if (existing) {
      existing.role = 'admin';
      existing.status = 'active';
      existing.emailVerified = true;
      existing.deletedAt = null;
      if (input.passwordHash) {
        existing.passwordHash = input.passwordHash;
      }
      await existing.save();
      return { user: existing, created: false };
    }
    if (!input.passwordHash) {
      throw new Error('Password hash is required when creating a new admin account');
    }
    const created = await UserModel.create({
      name: input.name,
      email: input.email.toLowerCase(),
      emailCanonical: input.emailCanonical,
      passwordHash: input.passwordHash,
      role: 'admin',
      emailVerified: true,
      status: 'active',
      timezone: 'UTC'
    });
    await SettingsModel.create({ userId: created._id });
    return { user: created, created: true };
  }
}
