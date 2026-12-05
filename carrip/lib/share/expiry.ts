/** 共有URLの有効日数（仕様書 FR-04: 作成から30日で失効し、失効後は 404） */
export const SHARE_EXPIRY_DAYS = 30

/** 作成日時から有効期限を求める */
export function shareExpiresAt(createdAt: Date = new Date()): Date {
  const expiresAt = new Date(createdAt)
  expiresAt.setDate(expiresAt.getDate() + SHARE_EXPIRY_DAYS)
  return expiresAt
}
