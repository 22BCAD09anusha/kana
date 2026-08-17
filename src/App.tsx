import { useEffect, useState } from 'react'
import { auth } from './lib/firebase'
import type { User } from 'firebase/auth'
import SplashScreen from './components/SplashScreen'
import Login from './components/Login'
import Register from './components/Register'
import Dashboard from './components/Dashboard'
import { onAuthChange, fetchUserProfile } from './lib/authService'
import type { UserProfile } from './types'

type Screen = 'splash' | 'login' | 'register'

export default function App() {
  const [screen, setScreen] = useState<Screen>('splash')
  const [authUser, setAuthUser] = useState<User | null>(null)
  const [profile, setProfile] = useState<UserProfile | null>(null)

  useEffect(() => {
    const unsubscribe = onAuthChange(async (user) => {
      setAuthUser(user)
      if (user) {
        // fetchUserProfile is cache-first: after login/register it returns instantly
        const p = await fetchUserProfile(user.uid)
        setProfile(p)
      } else {
        setProfile(null)
      }
    })
    return unsubscribe
  }, [])

  // Called by Login/Register when auth succeeds — sets profile immediately
  // so we don't wait for onAuthChange round-trip
  function handleAuthSuccess(p: UserProfile) {
    setAuthUser(auth.currentUser)
    setProfile(p)
  }

  // Logged in → Dashboard
  if (authUser && profile) {
    return <Dashboard profile={profile} />
  }

  return (
    <div className="min-h-screen">
      {screen === 'splash' && (
        <SplashScreen onFinish={() => setScreen('login')} />
      )}
      {screen === 'login' && (
        <Login
          onNavigateRegister={() => setScreen('register')}
          onAuthSuccess={handleAuthSuccess}
        />
      )}
      {screen === 'register' && (
        <Register
          onNavigateLogin={() => setScreen('login')}
          onAuthSuccess={handleAuthSuccess}
        />
      )}
    </div>
  )
}
