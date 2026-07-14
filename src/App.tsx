import React, { useState, useEffect, useRef } from 'react';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { 
  GoogleAuthProvider, signInWithPopup, signOut, 
  onAuthStateChanged, User as FirebaseUser,
  createUserWithEmailAndPassword, signInWithEmailAndPassword,
  updateProfile, signInAnonymously
} from 'firebase/auth';
import { 
  collection, query, where, onSnapshot, doc, getDoc, 
  setDoc, runTransaction, getDocFromServer 
} from 'firebase/firestore';
import { AppUser, Task } from './types';
import AppFrame from './components/AppFrame';
import TaskCard from './components/TaskCard';
import UserProfile from './components/UserProfile';
import AdminPanel from './components/AdminPanel';
import { 
  Home, User as UserIcon, ShieldAlert, Coins, Sparkles, 
  Search, ArrowLeft, Send, CheckCircle2, AlertCircle, Loader2,
  Smartphone, Mail, Lock
} from 'lucide-react';

export default function App() {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [userProfile, setUserProfile] = useState<AppUser | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  
  // Custom Auth state variables
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authMethod, setAuthMethod] = useState<'phone' | 'email'>('phone');
  const [displayNameInput, setDisplayNameInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  
  // Ref to bypass stale closures for display name during custom signup flow
  const registrationDisplayNameRef = useRef<string>('');
  
  // Navigation states
  const [activeScreen, setActiveScreen] = useState<'home' | 'profile' | 'admin'>('home');
  
  // Tasks states
  const [tasks, setTasks] = useState<Task[]>([]);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [proofText, setProofText] = useState('');
  const [isSubmittingProof, setIsSubmittingProof] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  
  // Feedback states
  const [appError, setAppError] = useState<string | null>(null);
  const [appSuccess, setAppSuccess] = useState<string | null>(null);

  // Categories list
  const categories = ['All', 'Social', 'Review', 'Survey', 'YouTube', 'App Install', 'Other'];

  // Test Connection to Firestore as required by validation rules
  useEffect(() => {
    async function testConnection() {
      try {
        await getDocFromServer(doc(db, 'test', 'connection'));
      } catch (error) {
        if (error instanceof Error && error.message.includes('the client is offline')) {
          console.error("Please check your Firebase configuration.");
        }
      }
    }
    testConnection();
  }, []);

  // Monitor Firebase Auth State
  useEffect(() => {
    let unsubProfile: (() => void) | null = null;

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setLoadingAuth(true);
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }

      if (user) {
        // If there's a custom user logged in, let the custom auth handling manage it
        const customSessionStr = localStorage.getItem('taskbazar_custom_user');
        if (customSessionStr) {
          try {
            const customSession = JSON.parse(customSessionStr);
            const userRef = doc(db, 'users', customSession.id);
            const snap = await getDoc(userRef);
            if (snap.exists() && snap.data().password === customSession.password) {
              const profile = { userId: snap.id, ...snap.data() } as AppUser;
              setUserProfile(profile);
              setFirebaseUser({
                ...user,
                uid: profile.userId,
                email: profile.email,
                displayName: profile.displayName
              } as any);
              setLoadingAuth(false);
              return;
            }
          } catch (e) {
            console.error("Custom session reload failed:", e);
          }
        }

        // Otherwise, this is a standard Google Sign-In user
        setFirebaseUser(user);
        
        // Listen/fetch User profile document
        const userRef = doc(db, 'users', user.uid);
        
        unsubProfile = onSnapshot(userRef, async (snap) => {
          if (snap.exists()) {
            setUserProfile({ userId: snap.id, ...snap.data() } as AppUser);
          } else {
            // Document doesn't exist, register user immediately in Firestore
            const defaultProfile: AppUser = {
              userId: user.uid,
              email: user.email || '',
              displayName: registrationDisplayNameRef.current || user.displayName || 'TaskBazar User',
              photoURL: user.photoURL || '',
              balance: 0,
              completedTasksCount: 0,
              createdAt: new Date().toISOString(),
              isAdmin: user.email === 'nabil780295@gmail.com' // Bootstrap admin
            };
            
            try {
              await setDoc(userRef, defaultProfile);
              setUserProfile(defaultProfile);
            } catch (err) {
              console.error('Error registering user profile:', err);
              handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
            }
          }
          setLoadingAuth(false);
        }, (error) => {
          handleFirestoreError(error, OperationType.GET, `users/${user.uid}`);
          setLoadingAuth(false);
        });
      } else {
        // Also check if there are custom credentials in localStorage for an auto-login attempt!
        const customSessionStr = localStorage.getItem('taskbazar_custom_user');
        if (customSessionStr) {
          try {
            const customSession = JSON.parse(customSessionStr);
            // Sign in anonymously first to get Firebase Auth context
            const anonUserCred = await signInAnonymously(auth);
            const userRef = doc(db, 'users', customSession.id);
            const snap = await getDoc(userRef);
            if (snap.exists() && snap.data().password === customSession.password) {
              const profile = { userId: snap.id, ...snap.data() } as AppUser;
              setUserProfile(profile);
              setFirebaseUser({
                ...anonUserCred.user,
                uid: profile.userId,
                email: profile.email,
                displayName: profile.displayName
              } as any);
              setLoadingAuth(false);
              return;
            }
          } catch (e) {
            console.error("Auto-login custom user failed:", e);
          }
        }

        setFirebaseUser(null);
        setUserProfile(null);
        setLoadingAuth(false);
      }
    });

    return () => {
      unsubscribe();
      if (unsubProfile) unsubProfile();
    };
  }, []);

  // Listen to Available Tasks
  useEffect(() => {
    if (!firebaseUser) return;

    // We only show "available" tasks to users
    const tasksQuery = query(collection(db, 'tasks'), where('status', '==', 'available'));
    
    const unsubscribe = onSnapshot(tasksQuery, (snapshot) => {
      const list: Task[] = [];
      snapshot.forEach(doc => {
        list.push({ taskId: doc.id, ...doc.data() } as Task);
      });
      // Sort tasks by creation descending
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      setTasks(list);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'tasks');
    });

    return () => unsubscribe();
  }, [firebaseUser]);

  // Handle Google Login via PopUp
  const handleGoogleLogin = async () => {
    setLoadingAuth(true);
    setAppError(null);
    try {
      const provider = new GoogleAuthProvider();
      // Ensure popup works best in sandboxed iframe environment
      await signInWithPopup(auth, provider);
    } catch (err) {
      console.error(err);
      setAppError('Failed to sign in. Please verify your browser popup permissions.');
    } finally {
      setLoadingAuth(false);
    }
  };

  // Handle Email & Password Registration
  const handleEmailRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = emailInput.trim();
    if (!cleanEmail || !passwordInput.trim() || !displayNameInput.trim()) {
      setAppError('সবগুলো ফিল্ড পূরণ করুন। (Please fill in all fields.)');
      return;
    }
    setLoadingAuth(true);
    setAppError(null);
    setAppSuccess(null);
    try {
      // 1. Sign in anonymously first to get a valid Firestore context
      const anonCred = await signInAnonymously(auth);

      // 2. Check if a user with this email already exists in Firestore
      const userRef = doc(db, 'users', cleanEmail);
      const userSnap = await getDoc(userRef);
      if (userSnap.exists()) {
        setAppError('এই ইমেইলটি ইতিপূর্বে ব্যবহার করা হয়েছে। (This email is already registered.)');
        setLoadingAuth(false);
        return;
      }

      // 3. Create the user profile in Firestore
      const newProfile: AppUser = {
        userId: cleanEmail,
        email: cleanEmail,
        displayName: displayNameInput.trim(),
        photoURL: '',
        balance: 0,
        completedTasksCount: 0,
        createdAt: new Date().toISOString(),
        isAdmin: cleanEmail === 'nabil780295@gmail.com', // Bootstrap admin
        password: passwordInput.trim()
      };

      await setDoc(userRef, newProfile);

      // 4. Save custom session to localStorage
      localStorage.setItem('taskbazar_custom_user', JSON.stringify({ id: cleanEmail, password: passwordInput.trim() }));

      // 5. Update state
      setUserProfile(newProfile);
      setFirebaseUser({
        ...anonCred.user,
        uid: cleanEmail,
        email: cleanEmail,
        displayName: displayNameInput.trim()
      } as any);

      setAppSuccess('অ্যাকাউন্ট সফলভাবে তৈরি হয়েছে! (Account created successfully!)');
    } catch (err: any) {
      console.error(err);
      setAppError(err.message || 'Error creating account.');
    } finally {
      setLoadingAuth(false);
    }
  };

  // Handle Email & Password Login
  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = emailInput.trim();
    if (!cleanEmail || !passwordInput.trim()) {
      setAppError('ইমেইল এবং পাসওয়ার্ড প্রদান করুন। (Please enter email and password.)');
      return;
    }
    setLoadingAuth(true);
    setAppError(null);
    setAppSuccess(null);
    try {
      // 1. Sign in anonymously first
      const anonCred = await signInAnonymously(auth);

      // 2. Fetch the user profile from Firestore
      const userRef = doc(db, 'users', cleanEmail);
      const userSnap = await getDoc(userRef);
      if (!userSnap.exists() || userSnap.data().password !== passwordInput.trim()) {
        setAppError('ভুল ইমেইল বা পাসওয়ার্ড। (Incorrect email or password.)');
        setLoadingAuth(false);
        return;
      }

      const profile = { userId: userSnap.id, ...userSnap.data() } as AppUser;

      // 3. Save custom session to localStorage
      localStorage.setItem('taskbazar_custom_user', JSON.stringify({ id: cleanEmail, password: passwordInput.trim() }));

      // 4. Update states
      setUserProfile(profile);
      setFirebaseUser({
        ...anonCred.user,
        uid: cleanEmail,
        email: profile.email,
        displayName: profile.displayName
      } as any);

      setAppSuccess('লগইন সফল হয়েছে! (Login successful!)');
    } catch (err: any) {
      console.error(err);
      setAppError(err.message || 'Error logging in.');
    } finally {
      setLoadingAuth(false);
    }
  };

  // Handle Mobile & Password Registration
  const handlePhoneRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPhone = phoneInput.trim();
    if (!cleanPhone || !passwordInput.trim() || !displayNameInput.trim()) {
      setAppError('সবগুলো ফিল্ড পূরণ করুন। (Please fill in all fields.)');
      return;
    }

    const mobileRegex = /^(01[3-9]\d{8})$/;
    if (!mobileRegex.test(cleanPhone)) {
      setAppError('১১ ডিজিটের সঠিক বাংলাদেশী মোবাইল নম্বর প্রদান করুন (যেমন: 017xxxxxxxx)।');
      return;
    }

    setLoadingAuth(true);
    setAppError(null);
    setAppSuccess(null);
    
    const simulatedEmail = `${cleanPhone}@taskbazar.com`;

    try {
      // 1. Sign in anonymously
      const anonCred = await signInAnonymously(auth);

      // 2. Check if already exists in Firestore
      const userRef = doc(db, 'users', cleanPhone);
      const userSnap = await getDoc(userRef);
      if (userSnap.exists()) {
        setAppError('এই মোবাইল নম্বরটি ইতিপূর্বে নিবন্ধিত হয়েছে। (This phone number is already registered.)');
        setLoadingAuth(false);
        return;
      }

      // 3. Create the profile in Firestore
      const newProfile: AppUser = {
        userId: cleanPhone,
        email: simulatedEmail,
        displayName: displayNameInput.trim(),
        photoURL: '',
        balance: 0,
        completedTasksCount: 0,
        createdAt: new Date().toISOString(),
        isAdmin: cleanPhone === '01634102999', // Bootstrap admin
        password: passwordInput.trim()
      };

      await setDoc(userRef, newProfile);

      // 4. Save custom session to localStorage
      localStorage.setItem('taskbazar_custom_user', JSON.stringify({ id: cleanPhone, password: passwordInput.trim() }));

      // 5. Update state
      setUserProfile(newProfile);
      setFirebaseUser({
        ...anonCred.user,
        uid: cleanPhone,
        email: simulatedEmail,
        displayName: displayNameInput.trim()
      } as any);

      setAppSuccess('মোবাইল নম্বর দিয়ে অ্যাকাউন্ট সফলভাবে তৈরি হয়েছে! (Mobile account registered!)');
    } catch (err: any) {
      console.error(err);
      setAppError(err.message || 'Error creating mobile account.');
    } finally {
      setLoadingAuth(false);
    }
  };

  // Handle Mobile & Password Login
  const handlePhoneLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPhone = phoneInput.trim();
    if (!cleanPhone || !passwordInput.trim()) {
      setAppError('মোবাইল নম্বর এবং পাসওয়ার্ড প্রদান করুন। (Please enter phone and password.)');
      return;
    }

    const mobileRegex = /^(01[3-9]\d{8})$/;
    if (!mobileRegex.test(cleanPhone)) {
      setAppError('১১ ডিজিটের সঠিক বাংলাদেশী মোবাইল নম্বর প্রদান করুন। (Please enter valid 11-digit mobile.)');
      return;
    }

    setLoadingAuth(true);
    setAppError(null);
    setAppSuccess(null);

    try {
      // 1. Sign in anonymously
      const anonCred = await signInAnonymously(auth);

      // 2. Fetch profile from Firestore
      const userRef = doc(db, 'users', cleanPhone);
      const userSnap = await getDoc(userRef);
      if (!userSnap.exists() || userSnap.data().password !== passwordInput.trim()) {
        setAppError('ভুল মোবাইল নম্বর বা পাসওয়ার্ড। (Incorrect mobile number or password.)');
        setLoadingAuth(false);
        return;
      }

      const profile = { userId: userSnap.id, ...userSnap.data() } as AppUser;

      // 3. Save custom session to localStorage
      localStorage.setItem('taskbazar_custom_user', JSON.stringify({ id: cleanPhone, password: passwordInput.trim() }));

      // 4. Update state
      setUserProfile(profile);
      setFirebaseUser({
        ...anonCred.user,
        uid: cleanPhone,
        email: profile.email,
        displayName: profile.displayName
      } as any);

      setAppSuccess('লগইন সফল হয়েছে! (Login successful!)');
    } catch (err: any) {
      console.error(err);
      setAppError(err.message || 'Error logging in.');
    } finally {
      setLoadingAuth(false);
    }
  };

  // Handle Log out
  const handleLogout = async () => {
    setAppError(null);
    try {
      localStorage.removeItem('taskbazar_custom_user');
      await signOut(auth);
      setActiveScreen('home');
    } catch (err) {
      console.error(err);
      setAppError('Error signing out.');
    }
  };

  // Handle Task Application Submission (Transaction)
  const handleSubmitApplication = async () => {
    if (!firebaseUser || !selectedTask) return;
    if (!proofText.trim()) {
      setAppError('Please enter a valid text-based proof of completion.');
      return;
    }

    setIsSubmittingProof(true);
    setAppError(null);
    setAppSuccess(null);

    try {
      const taskRef = doc(db, 'tasks', selectedTask.taskId);
      const appRef = doc(db, 'applications', `${firebaseUser.uid}_${selectedTask.taskId}`);

      // Perform transaction: transition task to "taken" and create a pending application
      await runTransaction(db, async (transaction) => {
        const taskSnap = await transaction.get(taskRef);
        if (!taskSnap.exists()) throw new Error('Task does not exist anymore');
        
        const taskData = taskSnap.data() as Task;
        if (taskData.status !== 'available') {
          throw new Error('This task is already claimed or taken by another user');
        }

        // 1. Transition Task status and lock it
        transaction.update(taskRef, {
          status: 'taken',
          appliedBy: firebaseUser.uid
        });

        // 2. Write Application Proof of Work
        transaction.set(appRef, {
          applicationId: `${firebaseUser.uid}_${selectedTask.taskId}`,
          taskId: selectedTask.taskId,
          taskTitle: selectedTask.title,
          amount: selectedTask.amount,
          userId: firebaseUser.uid,
          userEmail: firebaseUser.email || '',
          userName: firebaseUser.displayName || 'TaskBazar User',
          status: 'pending',
          submittedAt: new Date().toISOString(),
          proofOfWork: proofText.trim()
        });
      });

      setAppSuccess(`Applied successfully! Task hidden from other users. Awaiting Admin review.`);
      setSelectedTask(null);
      setProofText('');
      setTimeout(() => setAppSuccess(null), 4000);
    } catch (err) {
      console.error(err);
      setAppError(err instanceof Error ? err.message : 'Failed to submit application. Try again.');
    } finally {
      setIsSubmittingProof(false);
    }
  };

  // Filter tasks based on Search Query and Selected Category
  const filteredTasks = tasks.filter(task => {
    const matchesSearch = task.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
                          task.description.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCategory = selectedCategory === 'All' || task.category === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  return (
    <AppFrame>
      {/* 1. AUTHENTICATION / ONBOARDING SCREEN */}
      {!firebaseUser ? (
        <div className="flex-1 flex flex-col justify-between p-6 bg-[#fdfdfd] text-[#1a1a1a] relative overflow-hidden overflow-y-auto max-h-[92vh]">
          {/* Bangladesh Flag background highlights */}
          <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-48 h-48 bg-[#f42a41]/5 rounded-full blur-3xl opacity-60 pointer-events-none" />
          <div className="absolute bottom-1/4 left-1/2 -translate-x-1/2 w-72 h-72 bg-[#006a4e]/5 rounded-full blur-3xl opacity-60 pointer-events-none" />

          <div className="my-6 text-center relative z-10">
            <div className="mx-auto w-16 h-16 bg-gradient-to-br from-[#006a4e] to-[#004d39] rounded-2xl flex items-center justify-center shadow-md border border-[#006a4e]/10 mb-4 relative overflow-hidden">
              {/* Bangladeshi flag look red circle inside green box */}
              <div className="absolute w-6 h-6 bg-[#f42a41] rounded-full" />
              <Coins className="text-white relative z-10" size={26} />
            </div>
            
            <h1 className="text-3xl font-serif font-black tracking-tight leading-none text-[#006a4e]">
              Task<span className="text-[#f42a41]">Bazar</span>
            </h1>
            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mt-1.5 font-sans">
              Bangladesh's Premier Micro-Task Network
            </p>
          </div>

          {/* MAIN AUTHENTICATION FORM CARD */}
          <div className="bg-white border border-gray-150 rounded-3xl p-5 shadow-xs relative z-10 mb-6 font-sans">
            
            {/* Login vs Register Tabs */}
            <div className="flex border-b border-gray-100 mb-5">
              <button
                type="button"
                onClick={() => { setAuthMode('login'); setAppError(null); }}
                className={`flex-1 pb-3 text-sm font-bold transition-all border-b-2 cursor-pointer ${
                  authMode === 'login' ? 'border-[#006a4e] text-[#006a4e]' : 'border-transparent text-gray-400 hover:text-gray-600'
                }`}
              >
                লগইন (Login)
              </button>
              <button
                type="button"
                onClick={() => { setAuthMode('register'); setAppError(null); }}
                className={`flex-1 pb-3 text-sm font-bold transition-all border-b-2 cursor-pointer ${
                  authMode === 'register' ? 'border-[#006a4e] text-[#006a4e]' : 'border-transparent text-gray-400 hover:text-gray-600'
                }`}
              >
                নিবন্ধন (Register)
              </button>
            </div>

            {/* Error and Success alerts */}
            {appError && (
              <div className="bg-rose-50 border border-rose-150 text-[#f42a41] text-xs font-semibold p-3 rounded-xl flex items-center gap-2 mb-4 text-left">
                <AlertCircle size={15} className="shrink-0 text-[#f42a41]" />
                <span>{appError}</span>
              </div>
            )}
            {appSuccess && (
              <div className="bg-emerald-50 border border-emerald-150 text-[#006a4e] text-xs font-semibold p-3 rounded-xl flex items-center gap-2 mb-4 text-left">
                <CheckCircle2 size={15} className="shrink-0 text-[#006a4e]" />
                <span>{appSuccess}</span>
              </div>
            )}

            {/* Phone vs Email Switcher */}
            <div className="grid grid-cols-2 bg-gray-50 p-1 rounded-xl gap-1 mb-5">
              <button
                type="button"
                onClick={() => { setAuthMethod('phone'); setAppError(null); }}
                className={`py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  authMethod === 'phone' ? 'bg-white text-[#006a4e] shadow-3xs' : 'text-gray-500 hover:text-gray-700'
                }`}
              >
                <Smartphone size={13} />
                <span>মোবাইল (Mobile)</span>
              </button>
              <button
                type="button"
                onClick={() => { setAuthMethod('email'); setAppError(null); }}
                className={`py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  authMethod === 'email' ? 'bg-white text-[#006a4e] shadow-3xs' : 'text-gray-500 hover:text-gray-700'
                }`}
              >
                <Mail size={13} />
                <span>ইমেইল (Email)</span>
              </button>
            </div>

            {/* Form Content */}
            <form 
              onSubmit={
                authMode === 'login'
                  ? (authMethod === 'phone' ? handlePhoneLogin : handleEmailLogin)
                  : (authMethod === 'phone' ? handlePhoneRegister : handleEmailRegister)
              } 
              className="space-y-4 text-left"
            >
              {/* Full Name input for registration */}
              {authMode === 'register' && (
                <div>
                  <label className="block text-[10px] font-black text-gray-400 uppercase tracking-wider mb-1 pl-1">
                    সম্পূর্ণ নাম (Full Name)
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400">
                      <UserIcon size={14} />
                    </div>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Abid Hasan"
                      value={displayNameInput}
                      onChange={(e) => setDisplayNameInput(e.target.value)}
                      className="w-full pl-9 pr-4 py-2.5 text-xs bg-gray-50/50 border border-gray-150 rounded-xl focus:outline-hidden focus:border-[#006a4e] focus:ring-1 focus:ring-[#006a4e]/10 focus:bg-white text-gray-900 font-semibold"
                    />
                  </div>
                </div>
              )}

              {/* Email input */}
              {authMethod === 'email' ? (
                <div>
                  <label className="block text-[10px] font-black text-gray-400 uppercase tracking-wider mb-1 pl-1">
                    ইমেইল ঠিকানা (Email Address)
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400">
                      <Mail size={14} />
                    </div>
                    <input
                      type="email"
                      required
                      placeholder="example@gmail.com"
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      className="w-full pl-9 pr-4 py-2.5 text-xs bg-gray-50/50 border border-gray-150 rounded-xl focus:outline-hidden focus:border-[#006a4e] focus:ring-1 focus:ring-[#006a4e]/10 focus:bg-white text-gray-900 font-semibold"
                    />
                  </div>
                </div>
              ) : (
                /* Phone input */
                <div>
                  <label className="block text-[10px] font-black text-gray-400 uppercase tracking-wider mb-1 pl-1">
                    মোবাইল নম্বর (Bangladeshi Mobile No.)
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400 font-bold text-xs">
                      <Smartphone size={14} />
                    </div>
                    <input
                      type="tel"
                      required
                      placeholder="e.g. 01712345678"
                      maxLength={11}
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(e.target.value.replace(/\D/g, ''))}
                      className="w-full pl-9 pr-4 py-2.5 text-xs bg-gray-50/50 border border-gray-150 rounded-xl focus:outline-hidden focus:border-[#006a4e] focus:ring-1 focus:ring-[#006a4e]/10 focus:bg-white text-gray-900 font-semibold tracking-wider"
                    />
                  </div>
                </div>
              )}

              {/* Password input */}
              <div>
                <label className="block text-[10px] font-black text-gray-400 uppercase tracking-wider mb-1 pl-1">
                  পাসওয়ার্ড (Password - min 6 chars)
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400">
                    <Lock size={14} />
                  </div>
                  <input
                    type="password"
                    required
                    minLength={6}
                    placeholder="••••••"
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    className="w-full pl-9 pr-4 py-2.5 text-xs bg-gray-50/50 border border-gray-150 rounded-xl focus:outline-hidden focus:border-[#006a4e] focus:ring-1 focus:ring-[#006a4e]/10 focus:bg-white text-gray-900 font-semibold"
                  />
                </div>
              </div>

              {/* Submit button */}
              <button
                type="submit"
                disabled={loadingAuth}
                className="w-full bg-[#006a4e] hover:bg-[#004d39] disabled:bg-gray-100 disabled:text-gray-400 text-white font-bold py-3 px-4 rounded-xl text-xs tracking-wider uppercase transition-all duration-300 shadow-md flex items-center justify-center gap-2 cursor-pointer mt-2 shadow-[#006a4e]/10"
              >
                {loadingAuth ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : authMode === 'login' ? (
                  <span>লগইন করুন (Sign In)</span>
                ) : (
                  <span>অ্যাকাউন্ট তৈরি করুন (Sign Up)</span>
                )}
              </button>
            </form>

            {/* OR Divider */}
            <div className="flex items-center my-4">
              <div className="flex-1 border-t border-gray-100" />
              <span className="text-[10px] text-gray-400 font-bold px-3 uppercase tracking-wider">অথবা (OR)</span>
              <div className="flex-1 border-t border-gray-100" />
            </div>

            {/* Google Login as alternative */}
            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={loadingAuth}
              className="w-full bg-white hover:bg-gray-50 border border-gray-200 text-gray-700 font-bold py-3 px-4 rounded-xl text-xs tracking-wide transition-all duration-300 flex items-center justify-center gap-2 cursor-pointer shadow-3xs"
            >
              <span className="text-[#f42a41] font-black bg-[#f42a41]/5 rounded-full w-5 h-5 flex items-center justify-center text-xs border border-[#f42a41]/10 font-sans">G</span>
              <span>Google দিয়ে সরাসরি লগইন করুন</span>
            </button>
          </div>

          {/* CAMPAIGN ADVANTAGES ACCORDION / BOX */}
          <div className="bg-white border border-gray-100 rounded-3xl p-5 text-left shadow-xs mb-4">
            <h3 className="text-[10px] font-black text-[#f42a41] uppercase tracking-[0.2em] flex items-center gap-1.5 mb-3">
              <Sparkles size={14} />
              টাস্কবাজারের সুবিধাসমূহ (Features)
            </h3>
            <ul className="text-xs text-gray-600 space-y-2 list-disc pl-4 leading-relaxed font-sans">
              <li>ফেসবুক, ইউটিউব, সার্ভে ইত্যাদি সহজ কাজ করে আয় করুন</li>
              <li>কাজ সম্পন্ন হওয়ার পর পার্টনার এডমিন অনুমোদন করলেই ব্যালেন্স যোগ হবে</li>
              <li>মাত্র ২০ টাকা হলেই সরাসরি bKash ওয়ালেটে ক্যাশআউট করুন</li>
              <li>১০০% বিশ্বস্ত ও দ্রুত পেমেন্ট সার্ভিস</li>
            </ul>
          </div>
          
          <p className="text-[10px] text-gray-400 font-mono mb-2">Secured by Firebase Google Cloud Identity & DB</p>
        </div>
      ) : (
        /* 2. AUTHENTICATED SYSTEM */
        <div className="flex-1 flex flex-col justify-between h-full bg-slate-50">
          
          {/* TOP APP BAR */}
          <header className="bg-white border-b border-gray-100 text-[#1a1a1a] px-5 py-4 flex items-center justify-between sticky top-0 z-40 shadow-xs font-sans">
            <div className="flex items-center gap-2.5">
              <span className="bg-gradient-to-br from-[#006a4e] to-[#004d39] rounded-xl w-8 h-8 flex items-center justify-center text-white shadow-inner relative overflow-hidden">
                <div className="absolute top-1 right-1 w-1.5 h-1.5 bg-[#f42a41] rounded-full" />
                <Coins size={14} className="text-white relative z-10" />
              </span>
              <div>
                <h1 className="font-serif font-black text-base leading-none tracking-tight text-[#006a4e]">
                  Task<span className="text-[#f42a41]">Bazar</span>
                </h1>
                <p className="text-[10px] text-gray-500 font-black uppercase tracking-wider mt-0.5">৳ {userProfile?.balance || 0} BDT</p>
              </div>
            </div>

            {userProfile?.isAdmin && (
              <button 
                onClick={() => setActiveScreen(activeScreen === 'admin' ? 'home' : 'admin')}
                className={`flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider px-3 py-1.5 rounded-xl border transition-all cursor-pointer ${
                  activeScreen === 'admin' 
                    ? 'bg-[#f42a41] border-[#f42a41] text-white shadow-md shadow-[#f42a41]/10' 
                    : 'bg-gray-50 border-gray-150 text-gray-700 hover:text-gray-900'
                }`}
              >
                <ShieldAlert size={11} />
                <span>Admin {activeScreen === 'admin' ? 'Exit' : 'HQ'}</span>
              </button>
            )}
          </header>

          {/* APP NOTIFICATIONS / BANNERS */}
          {appSuccess && (
            <div className="bg-[#006a4e]/5 border-y border-[#006a4e]/10 text-[#006a4e] text-xs font-semibold px-5 py-3 flex items-center gap-2 z-50 font-sans">
              <CheckCircle2 size={16} className="text-[#006a4e]" />
              <span>{appSuccess}</span>
            </div>
          )}
          {appError && (
            <div className="bg-[#f42a41]/5 border-y border-[#f42a41]/10 text-[#f42a41] text-xs font-semibold px-5 py-3 flex items-center gap-2 z-50 font-sans">
              <AlertCircle size={16} className="text-[#f42a41]" />
              <span>{appError}</span>
            </div>
          )}

          {/* MAIN CONTENT CONTAINERS */}
          <main className="flex-1 overflow-y-auto">
            {/* SCREEN: HOME (TASKS LIST) */}
            {activeScreen === 'home' && !selectedTask && (
              <div className="p-5 space-y-6">
                
                {/* Search Bar */}
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 flex items-center pl-3.5 pointer-events-none text-slate-400">
                    <Search size={16} />
                  </span>
                  <input 
                    type="text" 
                    placeholder="Search campaigns..." 
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 bg-white border border-gray-150 rounded-2xl text-xs font-medium text-slate-800 placeholder-slate-400 focus:outline-hidden focus:border-[#006a4e] focus:ring-1 focus:ring-[#006a4e]/10 shadow-3xs"
                  />
                </div>

                {/* Categories Scrollable Pills */}
                <div>
                  <h3 className="text-[10px] font-black uppercase tracking-wider text-slate-400 mb-2 font-sans">Campaign Categories</h3>
                  <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none font-sans">
                    {categories.map(cat => (
                      <button
                        key={cat}
                        onClick={() => setSelectedCategory(cat)}
                        className={`text-xs font-bold px-3.5 py-1.5 rounded-xl border transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                          selectedCategory === cat 
                            ? 'bg-[#006a4e] text-white border-[#006a4e] shadow-sm' 
                            : 'bg-white text-slate-500 border-gray-100 hover:border-gray-200'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Tasks List */}
                <div className="space-y-4 font-sans">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-black font-serif text-[#006a4e] tracking-tight">Active Campaigns</h3>
                    <span className="text-[10px] text-gray-400 font-bold">{filteredTasks.length} positions available</span>
                  </div>

                  {filteredTasks.length === 0 ? (
                    <div className="text-center py-12 text-slate-400 bg-white border border-gray-100 rounded-3xl shadow-3xs">
                      <Sparkles className="mx-auto mb-2 opacity-20 text-[#006a4e]" size={32} />
                      <p className="text-xs font-extrabold text-gray-700">All caught up!</p>
                      <p className="text-[10px] text-gray-400 mt-0.5">Please check back later for new micro tasks.</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-4">
                      {filteredTasks.map(task => (
                        <TaskCard 
                          key={task.taskId} 
                          task={task} 
                          onSelect={(t) => {
                            setSelectedTask(t);
                            setProofText('');
                            setAppError(null);
                          }} 
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TASK APPLICATION OVERLAY / SCREEN */}
            {selectedTask && (
              <div className="p-5 flex flex-col min-h-full justify-between">
                <div>
                  {/* Back button */}
                  <button 
                    onClick={() => setSelectedTask(null)}
                    className="flex items-center gap-1.5 text-slate-500 hover:text-slate-800 text-xs font-bold mb-5 group cursor-pointer font-sans"
                  >
                    <ArrowLeft size={14} className="group-hover:-translate-x-0.5 transition-transform" />
                    <span>Back to Campaigns</span>
                  </button>

                  {/* Task details header */}
                  <div className="bg-white rounded-3xl border border-gray-100 p-5 shadow-xs space-y-4 font-sans">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-black bg-[#006a4e]/5 text-[#006a4e] border border-[#006a4e]/10 px-2.5 py-1 rounded-full uppercase">
                        {selectedTask.category}
                      </span>
                      <div className="flex items-center bg-[#006a4e] text-white px-3 py-1 rounded-xl">
                        <span className="text-xs font-bold mr-0.5">৳</span>
                        <span className="text-base font-black">{selectedTask.amount}</span>
                      </div>
                    </div>

                    <h2 className="font-serif font-black text-[#006a4e] text-xl leading-tight">{selectedTask.title}</h2>
                    
                    <div className="text-xs text-slate-400 font-semibold flex justify-between pt-1 border-t border-gray-50">
                      <span>Posted by: Partner Admin</span>
                      <span className="text-[#f42a41]">Deadline: {selectedTask.deadline}</span>
                    </div>
                  </div>

                  {/* Guidelines & instructions */}
                  <div className="mt-5 bg-white rounded-3xl border border-gray-100 p-5 shadow-xs font-sans">
                    <h3 className="text-xs font-black text-gray-400 uppercase tracking-wider mb-2">Campaign Guidelines</h3>
                    <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-wrap">{selectedTask.description}</p>
                  </div>

                  {/* Submit proof input form */}
                  <div className="mt-5 space-y-2 font-sans">
                    <label className="block text-xs font-black text-gray-400 uppercase tracking-wider pl-1">
                      Submit Proof of Completion
                    </label>
                    <textarea 
                      required
                      rows={5}
                      placeholder="e.g. Enter your channel name, username, code, or details as specified in the guidelines."
                      value={proofText}
                      onChange={(e) => setProofText(e.target.value)}
                      className="w-full px-4 py-3 text-xs bg-white border border-gray-150 rounded-2xl focus:outline-hidden focus:border-[#006a4e] focus:ring-1 focus:ring-[#006a4e]/10 text-slate-800 font-medium leading-relaxed shadow-3xs"
                    />
                  </div>
                </div>

                {/* Submit action button */}
                <div className="mt-8 mb-4 font-sans">
                  <button
                    onClick={handleSubmitApplication}
                    disabled={isSubmittingProof || !proofText.trim()}
                    className="w-full bg-[#006a4e] hover:bg-[#004d39] disabled:bg-gray-100 disabled:text-gray-400 text-white font-bold py-4 px-6 rounded-2xl text-xs tracking-wider uppercase transition-all duration-300 shadow-md flex items-center justify-center gap-2 cursor-pointer shadow-[#006a4e]/10"
                  >
                    {isSubmittingProof ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <Send size={14} />
                    )}
                    <span>Submit Earning Claim (৳{selectedTask.amount})</span>
                  </button>
                  <p className="text-[10px] text-center text-slate-400 mt-2 leading-relaxed px-4">
                    After submission, this task is reserved and hidden from others while partner admins verify your claim.
                  </p>
                </div>
              </div>
            )}

            {/* SCREEN: USER PROFILE */}
            {activeScreen === 'profile' && userProfile && (
              <UserProfile 
                userProfile={userProfile} 
                onLogout={handleLogout} 
              />
            )}

            {/* SCREEN: ADMIN PANEL */}
            {activeScreen === 'admin' && userProfile?.isAdmin && (
              <AdminPanel />
            )}
          </main>

          {/* BOTTOM BOTTOM NAVIGATION BAR */}
          <footer className="bg-white border-t border-gray-100 py-2.5 px-6 flex items-center justify-around z-40 shadow-lg font-sans">
            <button
              onClick={() => {
                setActiveScreen('home');
                setSelectedTask(null);
              }}
              className={`flex flex-col items-center gap-1 transition-colors cursor-pointer ${
                activeScreen === 'home' && !selectedTask ? 'text-[#006a4e] font-bold' : 'text-slate-400 hover:text-slate-600'
              }`}
            >
              <Home size={18} />
              <span className="text-[9px] font-bold uppercase tracking-wider">Campaigns</span>
            </button>

            <button
              onClick={() => {
                setActiveScreen('profile');
                setSelectedTask(null);
              }}
              className={`flex flex-col items-center gap-1 transition-colors cursor-pointer ${
                activeScreen === 'profile' ? 'text-[#006a4e] font-bold' : 'text-slate-400 hover:text-slate-600'
              }`}
            >
              <UserIcon size={18} />
              <span className="text-[9px] font-bold uppercase tracking-wider">My Ledger</span>
            </button>
          </footer>

        </div>
      )}
    </AppFrame>
  );
}
