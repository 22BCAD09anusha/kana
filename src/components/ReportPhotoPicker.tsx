import { useRef, useState } from 'react'
import { Camera, Loader2, X } from 'lucide-react'
import { uploadReviewPhoto } from '../lib/cloudinaryUpload'

// Photo picker for "Report a problem" (up to `max` photos, default 4 to match
// the Firestore rules for /issues). Uploads each photo to Cloudinary through
// uploadReviewPhoto and hands the URLs back via onChange.
interface Props {
  urls: string[]
  onChange: (urls: string[]) => void
  disabled?: boolean
  max?: number
}

export default function ReportPhotoPicker({ urls, onChange, disabled, max = 4 }: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return
    setError(null)
    setUploading(true)
    let current = urls
    try {
      for (const file of Array.from(files).slice(0, max - urls.length)) {
        const url = await uploadReviewPhoto(file)
        current = [...current, url]
        onChange(current) // keep photos that already uploaded even if a later one fails
      }
    } catch (e) {
      setError((e as Error).message || 'Photo upload failed. Please try again.')
    } finally {
      setUploading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  const canAdd = urls.length < max && !disabled && !uploading

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {urls.map((u) => (
          <div key={u} className="relative h-20 w-20 overflow-hidden rounded-lg border border-charcoal-900/10">
            <img src={u} alt="Attached photo" className="h-full w-full object-cover" />
            <button
              type="button"
              aria-label="Remove photo"
              disabled={disabled || uploading}
              onClick={() => onChange(urls.filter((x) => x !== u))}
              className="absolute right-1 top-1 rounded-full bg-black/60 p-0.5 text-white"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        ))}
        {urls.length < max && (
          <button
            type="button"
            disabled={!canAdd}
            onClick={() => inputRef.current?.click()}
            className="flex h-20 w-20 flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-charcoal-900/25 font-body text-[11px] text-charcoal-900/50 disabled:opacity-50"
          >
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
            {uploading ? 'Uploading' : 'Add photo'}
          </button>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => handleFiles(e.target.files)}
      />
      <p className="mt-1.5 font-body text-[11px] text-charcoal-900/50">Up to {max} photos so the kitchen can see what happened.</p>
      {error && <p className="mt-1 font-body text-[11.5px] text-chili-600">{error}</p>}
    </div>
  )
}
