import { useEffect, useState } from 'react'
import { auth } from './lib/firebase'
import type { User } from 'firebase/auth'
import SplashScreen from './components/SplashScreen'
import Login from './components/Login'
import Register from './components/Register'
import Dashboard from './components/Dashboard'
import CookApplicationStatus from './components/CookApplicationStatus'
import AccountStatus from './components/AccountStatus'
import { onAuthChange, subscribeToUserProfile } from './lib/authService'
import type { UserProfile } from './types'

type Screen = 'splash' | 'login' | 'register'

export default function App() {
  const [screen, setScreen] = useState<Screen>('splash')
  const [authUser, setAuthUser] = useState<User | null>(null)
  const [profile, setProfile] = useState<UserProfile | null>(null)

  useEffect(() => {
    let unsubscribeProfile: (() => void) | null = null
    const unsubscribeAuth = onAuthChange((user) => {
      unsubscribeProfile?.()
      unsubscribeProfile = null
      setAuthUser(user)
      setProfile(null)
      if (user) {
        unsubscribeProfile = subscribeToUserProfile(user.uid, setProfile)
      } else {
        setProfile(null)
      }
    })
    return () => {
      unsubscribeProfile?.()
      unsubscribeAuth()
    }
  }, [])

  // Called by Login/Register when auth succeeds — sets profile immediately
  // so we don't wait for onAuthChange round-trip
  function handleAuthSuccess(p: UserProfile) {
    setAuthUser(auth.currentUser)
    setProfile(p)
  }

  // Logged in → Dashboard
  if (authUser && profile) {
    if (profile.accountStatus === 'suspended') {
      return <AccountStatus profile={profile} />
    }
    if (profile.role === 'cook'
      && (!profile.fssaiVerified || profile.verificationStatus !== 'verified')) {
      return <CookApplicationStatus profile={profile} />
    }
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
