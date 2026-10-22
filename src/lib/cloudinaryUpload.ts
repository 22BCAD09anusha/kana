// Keep review photos on the same unsigned Cloudinary account/preset as the
// FSSAI certificate and dish image uploads.
const CLOUD_NAME = 'zehigxx4'
const UPLOAD_PRESET = 'abcdefg'

export const MAX_REVIEW_PHOTOS = 3
const MAX_BYTES = 5 * 1024 * 1024

export function validateReviewPhoto(file: File | null): string | null {
  if (!file) return 'Please choose a photo.'
  if (!file.type.startsWith('image/')) return 'Only image files can be attached.'
  if (file.size > MAX_BYTES) return 'Each photo must be under 5 MB.'
  return null
}

export async function uploadReviewPhoto(file: File): Promise<string> {
  const err = validateReviewPhoto(file)
  if (err) throw new Error(err)
  const body = new FormData()
  body.append('file', file)
  body.append('upload_preset', UPLOAD_PRESET)
  body.append('folder', 'kana/review-photos')

  const res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`, { method: 'POST', body })
  if (!res.ok) throw new Error('Photo upload failed. Please try again.')
  const data = (await res.json()) as { secure_url?: string }
  if (!data.secure_url) throw new Error('Photo upload failed. Please try again.')
  return data.secure_url
}
