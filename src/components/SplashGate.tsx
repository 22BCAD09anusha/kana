import { useState, type ReactNode } from 'react'
import SplashScreen from './SplashScreen'

// Shows the splash until it finishes (60 seconds, or SKIP), then renders the app.
export default function SplashGate({ children }: { children: ReactNode }) {
  const [done, setDone] = useState(false)
  if (!done) return <SplashScreen onFinish={() => setDone(true)} />
  return <>{children}</>
}