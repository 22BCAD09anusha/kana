import { useRef, useState } from 'react'
import { Camera, Loader2, X } from 'lucide-react'
import { uploadReviewPhoto, validateReviewPhoto, MAX_REVIEW_PHOTOS } from '../lib/cloudinaryUpload'

interface Props {
  urls: string[]
  onChange: (urls: string[]) => void
  disabled?: boolean
}

// Customer-side: attach up to 3 photos (e.g. spoilt food) to a review.
// Uploads immediately to Cloudinary; the parent just keeps the URL list and
// passes it to submitReview(order, rating, comment, urls).
export default function ReviewPhotoPicker({ urls, onChange, disabled }: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleFiles(files: FileList | null) {
    if (!files) return
    setError(null)
    const room = MAX_REVIEW_PHOTOS - urls.length
    const picked = Array.from(files).slice(0, room)
    for (const f of picked) {
      const v = validateReviewPhoto(f)
      if (v) { setError(v); return }
    }
    setUploading(true)
    try {
      const uploaded: string[] = []
      for (const f of picked) uploaded.push(await uploadReviewPhoto(f))
      onChange([...urls, ...uploaded])
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setUploading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        {urls.map((u) => (
          <div key={u} className="relative h-16 w-16 overflow-hidden rounded-lg border border-charcoal-900/10">
            <img src={u} alt="Attached" className="h-full w-full object-cover" />
            <button
              type="button"
              onClick={() => onChange(urls.filter((x) => x !== u))}
              className="absolute right-0.5 top-0.5 rounded-full bg-charcoal-900/70 p-0.5 text-white"
              aria-label="Remove photo"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        ))}
        {urls.length < MAX_REVIEW_PHOTOS && (
          <button
            type="button"
            disabled={disabled || uploading}
            onClick={() => inputRef.current?.click()}
            className="flex h-16 w-16 flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-charcoal-900/25 font-body text-[10px] text-charcoal-900/50 transition hover:border-chili-500/40 disabled:opacity-50"
          >
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
            {uploading ? 'Uploading' : 'Add photo'}
          </button>
        )}
      </div>
      <input ref={inputRef} type="file" accept="image/*" multiple hidden onChange={(e) => handleFiles(e.target.files)} />
      <p className="mt-1.5 font-body text-[11px] text-charcoal-900/40">
        Share a photo of your meal to show others what you enjoyed. Add up to {MAX_REVIEW_PHOTOS} photos.
      </p>
      {error && <p className="mt-1 font-body text-[12px] text-chili-500">{error}</p>}
    </div>
  )
}
