import React, { useState, useEffect } from 'react';
import { db, auth, handleFirestoreError, OperationType } from '../firebase';
import { AppUser, TaskApplication, PayoutRequest } from '../types';
import { collection, query, where, onSnapshot, doc, runTransaction, getDoc, serverTimestamp } from 'firebase/firestore';
import { 
  User, Wallet, CheckCircle, Clock, XCircle, Send, ArrowUpRight, 
  History, Smartphone, CreditCard, Loader2, LogOut, CheckSquare 
} from 'lucide-react';
import { motion } from 'motion/react';

interface UserProfileProps {
  userProfile: AppUser;
  onLogout: () => void;
}

export default function UserProfile({ userProfile, onLogout }: UserProfileProps) {
  const [bKashNumber, setBKashNumber] = useState(userProfile.bKashNumber || '');
  const [isUpdatingBKash, setIsUpdatingBKash] = useState(false);
  const [payoutAmount, setPayoutAmount] = useState('20');
  const [isRequestingPayout, setIsRequestingPayout] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  
  const [applications, setApplications] = useState<TaskApplication[]>([]);
  const [payouts, setPayouts] = useState<PayoutRequest[]>([]);
  const [activeTab, setActiveTab] = useState<'applications' | 'payouts'>('applications');
  const [loadingHistory, setLoadingHistory] = useState(true);

  // Subscribe to user's applications and payout requests
  useEffect(() => {
    if (!userProfile.userId) return;

    setLoadingHistory(true);
    
    const appsQuery = query(
      collection(db, 'applications'),
      where('userId', '==', userProfile.userId)
    );
    
    const payoutsQuery = query(
      collection(db, 'payouts'),
      where('userId', '==', userProfile.userId)
    );

    const unsubApps = onSnapshot(appsQuery, (snapshot) => {
      const list: TaskApplication[] = [];
      snapshot.forEach(doc => {
        list.push({ applicationId: doc.id, ...doc.data() } as TaskApplication);
      });
      // Sort by submitted time descending
      list.sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
      setApplications(list);
      setLoadingHistory(false);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'applications');
    });

    const unsubPayouts = onSnapshot(payoutsQuery, (snapshot) => {
      const list: PayoutRequest[] = [];
      snapshot.forEach(doc => {
        list.push({ payoutId: doc.id, ...doc.data() } as PayoutRequest);
      });
      // Sort by requested time descending
      list.sort((a, b) => new Date(b.requestedAt).getTime() - new Date(a.requestedAt).getTime());
      setPayouts(list);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'payouts');
    });

    return () => {
      unsubApps();
      unsubPayouts();
    };
  }, [userProfile.userId]);

  // Handle bKash Number Update
  const handleUpdateBKash = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bKashNumber.trim()) return;
    
    // Check for valid Bangladeshi mobile number (11 digits, e.g. 017xxxxxxxx)
    const mobileRegex = /^(?:\+88|88)?(01[3-9]\d{8})$/;
    if (!mobileRegex.test(bKashNumber)) {
      setErrorMessage('Please enter a valid 11-digit Bangladeshi mobile number.');
      return;
    }

    setIsUpdatingBKash(true);
    setErrorMessage('');
    setSuccessMessage('');

    try {
      const userRef = doc(db, 'users', userProfile.userId);
      
      // Update in transaction or simple write (it's user self update so simple write is approved by rules)
      await runTransaction(db, async (transaction) => {
        const userDoc = await transaction.get(userRef);
        if (!userDoc.exists()) throw new Error('User profile does not exist');
        transaction.update(userRef, { bKashNumber });
      });

      setSuccessMessage('bKash wallet updated successfully.');
      setTimeout(() => setSuccessMessage(''), 3000);
    } catch (err) {
      setErrorMessage('Failed to update bKash number.');
      console.error(err);
    } finally {
      setIsUpdatingBKash(false);
    }
  };

  // Handle Payout Request
  const handleRequestPayout = async () => {
    const amountNum = parseFloat(payoutAmount);
    
    if (isNaN(amountNum) || amountNum < 20) {
      setErrorMessage('Minimum payout is 20৳.');
      return;
    }

    if (amountNum > userProfile.balance) {
      setErrorMessage('Insufficient balance for this payout.');
      return;
    }

    if (!userProfile.bKashNumber && !bKashNumber) {
      setErrorMessage('Please save your bKash personal wallet number first.');
      return;
    }

    const finalBKash = bKashNumber || userProfile.bKashNumber;
    setIsRequestingPayout(true);
    setErrorMessage('');
    setSuccessMessage('');

    try {
      const userRef = doc(db, 'users', userProfile.userId);
      const payoutId = `${userProfile.userId}_${Date.now()}`;
      const payoutRef = doc(db, 'payouts', payoutId);

      // Perform atomic transaction: deduct balance and create payout request in a single batch
      await runTransaction(db, async (transaction) => {
        const userSnap = await transaction.get(userRef);
        if (!userSnap.exists()) throw new Error('User profile not found');
        
        const currentBalance = userSnap.data().balance || 0;
        if (currentBalance < amountNum) {
          throw new Error('Insufficient balance in Firestore profile');
        }

        // Deduct balance
        transaction.update(userRef, {
          balance: currentBalance - amountNum
        });

        // Write payout request
        transaction.set(payoutRef, {
          payoutId,
          userId: userProfile.userId,
          userEmail: userProfile.email,
          userName: userProfile.displayName,
          amount: amountNum,
          bKashNumber: finalBKash,
          status: 'pending',
          requestedAt: new Date().toISOString()
        });
      });

      setSuccessMessage(`Successfully requested payout of ৳${amountNum}!`);
      setPayoutAmount('20');
      setTimeout(() => setSuccessMessage(''), 3000);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Error submitting payout request.');
      console.error(err);
    } finally {
      setIsRequestingPayout(false);
    }
  };

  return (
    <div className="flex flex-col flex-1 pb-16">
      {/* Header Profile Section */}
      <div className="bg-gradient-to-br from-[#006a4e] to-[#004d39] text-white px-5 py-8 rounded-b-[32px] shadow-lg relative overflow-hidden">
        {/* Flag red circle decoration for Bangladesh theme */}
        <div className="absolute right-[-20px] top-[-20px] w-36 h-36 bg-[#f42a41] opacity-20 rounded-full" />
        
        <div className="flex items-center gap-4 relative z-10">
          {userProfile.photoURL ? (
            <img 
              src={userProfile.photoURL} 
              alt={userProfile.displayName} 
              referrerPolicy="no-referrer"
              className="w-16 h-16 rounded-full border-2 border-white/20 shadow-md object-cover"
            />
          ) : (
            <div className="w-16 h-16 rounded-full bg-[#006a4e] flex items-center justify-center border-2 border-white/20 shadow-md text-2xl font-bold font-serif">
              {userProfile.displayName?.charAt(0).toUpperCase()}
            </div>
          )}

          <div className="flex-1">
            <div className="flex items-center justify-between">
              <h2 className="font-serif italic font-bold text-xl tracking-tight leading-none mb-1">{userProfile.displayName}</h2>
              <button 
                onClick={onLogout}
                className="p-1.5 hover:bg-white/10 rounded-lg transition-colors text-emerald-200 hover:text-white"
                title="Logout"
              >
                <LogOut size={18} />
              </button>
            </div>
            <p className="text-xs text-emerald-100/80 font-sans">
              {userProfile.email.endsWith('@taskbazar.com') 
                ? `Mobile: ${userProfile.email.split('@')[0]}` 
                : userProfile.email}
            </p>
            {userProfile.isAdmin && (
              <span className="mt-1.5 inline-block text-[10px] bg-[#f42a41] text-white font-bold px-2 py-0.5 rounded-md uppercase tracking-wider">
                Admin Partner
              </span>
            )}
          </div>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-2 gap-3 mt-6 relative z-10 font-sans">
          <div className="bg-white/10 backdrop-blur-xs p-4 rounded-2xl border border-white/15">
            <span className="text-[10px] text-emerald-200 uppercase tracking-widest font-black flex items-center gap-1">
              <Wallet size={12} />
              Your Balance
            </span>
            <div className="mt-1.5 flex items-baseline gap-1">
              <span className="text-2xl font-serif italic font-extrabold text-white">৳{userProfile.balance}</span>
            </div>
          </div>

          <div className="bg-white/10 backdrop-blur-xs p-4 rounded-2xl border border-white/15">
            <span className="text-[10px] text-emerald-200 uppercase tracking-widest font-black flex items-center gap-1">
              <CheckSquare size={12} />
              Completed Tasks
            </span>
            <div className="mt-1.5 flex items-baseline gap-1">
              <span className="text-2xl font-serif italic font-extrabold text-white">{userProfile.completedTasksCount}</span>
              <span className="text-[10px] text-emerald-200 font-sans">tasks</span>
            </div>
          </div>
        </div>
      </div>

      <div className="px-5 mt-6">
        {/* Error / Success Banners */}
        {errorMessage && (
          <div className="bg-rose-50 border border-rose-150 text-[#f42a41] text-xs rounded-xl p-3 mb-4 font-semibold font-sans">
            {errorMessage}
          </div>
        )}
        {successMessage && (
          <div className="bg-[#006a4e]/5 border border-[#006a4e]/10 text-[#006a4e] text-xs rounded-xl p-3 mb-4 font-semibold font-sans">
            {successMessage}
          </div>
        )}

        {/* bKash configuration */}
        <form onSubmit={handleUpdateBKash} className="bg-white rounded-2xl p-4 border border-gray-100 shadow-xs mb-5 font-sans">
          <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-3 flex items-center gap-1.5">
            <Smartphone size={14} className="text-gray-400" />
            Configure bKash Number
          </h3>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <input 
                type="text" 
                placeholder="e.g. 01712345678"
                value={bKashNumber}
                onChange={(e) => setBKashNumber(e.target.value)}
                className="w-full pl-3 pr-3 py-2 text-sm bg-slate-50 border border-gray-150 rounded-xl focus:outline-hidden focus:border-[#006a4e] focus:bg-white text-gray-900 font-medium"
              />
            </div>
            <button
              type="submit"
              disabled={isUpdatingBKash || !bKashNumber.trim() || bKashNumber === userProfile.bKashNumber}
              className="bg-[#006a4e] hover:bg-[#004d39] disabled:bg-gray-100 disabled:text-gray-400 text-white font-bold text-xs px-4 rounded-xl transition-all duration-200 flex items-center gap-1 cursor-pointer"
            >
              {isUpdatingBKash ? <Loader2 size={12} className="animate-spin" /> : <Send size={12} />}
              <span>Save</span>
            </button>
          </div>
        </form>

        {/* Payout Cash Out Interface */}
        <div className="bg-[#f42a41]/5 rounded-3xl p-5 border border-[#f42a41]/10 flex flex-col items-center text-center mb-5 font-sans">
          <div className="flex flex-col items-center justify-center">
            <div>
              <h3 className="text-[10px] font-black text-[#f42a41] uppercase tracking-[0.2em] mb-2 flex items-center justify-center gap-1">
                <CreditCard size={12} /> Wallet Cashout via bKash
              </h3>
              <p className="text-[11px] text-gray-500 max-w-xs mt-1 leading-relaxed">
                Minimum withdraw is 20৳. Requests processed in 24 hours.
              </p>
            </div>
          </div>

          <div className="w-full flex flex-col gap-3 font-sans">
            <div className="flex items-center justify-center bg-white border border-gray-100 rounded-xl p-1.5 mx-auto w-36">
              <span className="text-sm font-bold text-[#f42a41] pl-2">৳</span>
              <input 
                type="number" 
                min="20"
                value={payoutAmount}
                onChange={(e) => setPayoutAmount(e.target.value)}
                className="w-full text-right pr-3 py-1 text-base font-extrabold bg-transparent border-0 focus:outline-hidden text-gray-900"
              />
            </div>

            <button
              onClick={handleRequestPayout}
              disabled={isRequestingPayout || userProfile.balance < 20 || userProfile.balance < parseFloat(payoutAmount)}
              className="w-full py-3 bg-[#f42a41] hover:bg-[#d61e34] disabled:bg-gray-200 disabled:text-gray-400 text-white rounded-xl font-bold text-xs tracking-wide uppercase transition-all duration-200 flex items-center justify-center gap-1.5 shadow-md shadow-[#f42a41]/10 cursor-pointer"
            >
              {isRequestingPayout ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <ArrowUpRight size={13} />
              )}
              <span>Request ৳{payoutAmount} Cashout</span>
            </button>
          </div>
        </div>

        {/* History Tabs */}
        <div className="flex border-b border-gray-100 mb-4 bg-gray-100/50 p-1 rounded-xl font-sans">
          <button
            onClick={() => setActiveTab('applications')}
            className={`flex-1 text-center py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
              activeTab === 'applications' 
                ? 'bg-white text-[#006a4e] shadow-xs' 
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Tasks History ({applications.length})
          </button>
          <button
            onClick={() => setActiveTab('payouts')}
            className={`flex-1 text-center py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
              activeTab === 'payouts' 
                ? 'bg-white text-[#f42a41] shadow-xs' 
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Withdrawals ({payouts.length})
          </button>
        </div>

        {/* History List Content */}
        {loadingHistory ? (
          <div className="flex items-center justify-center py-10">
            <Loader2 className="animate-spin text-emerald-600" size={24} />
          </div>
        ) : activeTab === 'applications' ? (
          <div className="space-y-3">
            {applications.length === 0 ? (
              <div className="text-center py-8 text-slate-400 bg-white border border-slate-100 rounded-2xl">
                <History className="mx-auto mb-2 opacity-30" size={28} />
                <p className="text-xs font-semibold">No applications yet</p>
                <p className="text-[10px] text-slate-400 mt-0.5">Apply for tasks on the home screen!</p>
              </div>
            ) : (
              applications.map((app) => (
                <div key={app.applicationId} className="bg-white rounded-2xl border border-slate-100 p-4 shadow-2xs">
                  <div className="flex items-start justify-between">
                    <div>
                      <h4 className="font-bold text-slate-800 text-sm leading-snug">{app.taskTitle}</h4>
                      <p className="text-[10px] text-slate-400 mt-0.5">Submitted {new Date(app.submittedAt).toLocaleDateString()}</p>
                    </div>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider flex items-center gap-1 ${
                      app.status === 'approved' 
                        ? 'bg-[#006a4e]/5 text-[#006a4e]' 
                        : app.status === 'rejected' 
                        ? 'bg-[#f42a41]/5 text-[#f42a41]' 
                        : 'bg-amber-50 text-amber-700'
                    }`}>
                      {app.status === 'approved' && <CheckCircle size={10} />}
                      {app.status === 'rejected' && <XCircle size={10} />}
                      {app.status === 'pending' && <Clock size={10} />}
                      {app.status}
                    </span>
                  </div>

                  <div className="mt-3 bg-slate-50 rounded-xl p-3 border border-slate-100">
                    <p className="text-[11px] text-slate-400 font-bold uppercase tracking-wider">Submitted Proof</p>
                    <p className="text-xs text-slate-600 mt-1 line-clamp-3 leading-relaxed whitespace-pre-wrap">{app.proofOfWork}</p>
                  </div>

                  {app.adminNotes && (
                    <div className="mt-2.5 bg-rose-50/50 rounded-xl p-3 border border-rose-100/30 text-xs">
                      <p className="font-bold text-slate-700 flex items-center gap-1">
                        <span>💡 Partner Feedback:</span>
                      </p>
                      <p className="text-slate-600 mt-0.5 italic">"{app.adminNotes}"</p>
                    </div>
                  )}

                  <div className="mt-3 pt-3 border-t border-gray-50 flex items-center justify-between">
                    <span className="text-[10px] text-slate-400 font-semibold">Reward potential:</span>
                    <span className="text-sm font-serif italic font-extrabold text-[#006a4e]">৳{app.amount}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {payouts.length === 0 ? (
              <div className="text-center py-8 text-slate-400 bg-white border border-slate-100 rounded-2xl">
                <Wallet className="mx-auto mb-2 opacity-30" size={28} />
                <p className="text-xs font-semibold">No payout requests</p>
                <p className="text-[10px] text-slate-400 mt-0.5">Reach 20৳ in balance to claim!</p>
              </div>
            ) : (
              payouts.map((p) => (
                <div key={p.payoutId} className="bg-white rounded-2xl border border-gray-100 p-4 shadow-2xs font-sans">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-black text-[#f42a41] uppercase">bKash payout</span>
                        <span className="text-xs text-slate-400 font-mono">({p.bKashNumber})</span>
                      </div>
                      <p className="text-[10px] text-slate-400 mt-0.5">Requested {new Date(p.requestedAt).toLocaleDateString()}</p>
                    </div>
                    
                    <div className="text-right">
                      <div className="text-sm font-serif italic font-extrabold text-gray-900">৳{p.amount}</div>
                      <span className={`inline-block mt-1 text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full ${
                        p.status === 'paid' 
                          ? 'bg-[#006a4e]/5 text-[#006a4e]' 
                          : 'bg-amber-50 text-amber-700'
                      }`}>
                        {p.status}
                      </span>
                    </div>
                  </div>
                  {p.paidAt && (
                    <p className="text-[9px] text-[#006a4e] font-semibold mt-2 border-t border-gray-50 pt-1.5">
                      ✓ Paid out successfully on {new Date(p.paidAt).toLocaleDateString()}
                    </p>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
