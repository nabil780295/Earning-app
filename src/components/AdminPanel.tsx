import React, { useState, useEffect } from 'react';
import { db, auth, handleFirestoreError, OperationType } from '../firebase';
import { Task, TaskApplication, PayoutRequest, AppUser } from '../types';
import { 
  collection, query, where, onSnapshot, doc, runTransaction, 
  setDoc, deleteDoc, updateDoc, getDocs 
} from 'firebase/firestore';
import { 
  Plus, CheckSquare, Clock, Users, DollarSign, ListCollapse, 
  Check, X, Award, Smartphone, Loader2, RefreshCw, Send, ShieldAlert 
} from 'lucide-react';

export default function AdminPanel() {
  const [activeTab, setActiveTab] = useState<'post' | 'applications' | 'payouts' | 'users'>('post');
  
  // Task posting state
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskAmount, setTaskAmount] = useState('5');
  const [taskDeadline, setTaskDeadline] = useState('');
  const [taskCategory, setTaskCategory] = useState('Social');
  const [isPostingTask, setIsPostingTask] = useState(false);

  // Lists state
  const [pendingApps, setPendingApps] = useState<TaskApplication[]>([]);
  const [pendingPayouts, setPendingPayouts] = useState<PayoutRequest[]>([]);
  const [users, setUsers] = useState<AppUser[]>([]);
  const [loading, setLoading] = useState(true);

  // Action notes/feedback maps (keyed by item ID)
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [processingId, setProcessingId] = useState<string | null>(null);

  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const categories = ['Social', 'Review', 'Survey', 'YouTube', 'App Install', 'Other'];

  useEffect(() => {
    setLoading(true);

    // 1. Listen to pending applications
    const appsQuery = query(collection(db, 'applications'), where('status', '==', 'pending'));
    const unsubApps = onSnapshot(appsQuery, (snapshot) => {
      const list: TaskApplication[] = [];
      snapshot.forEach(doc => {
        list.push({ applicationId: doc.id, ...doc.data() } as TaskApplication);
      });
      list.sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
      setPendingApps(list);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'applications');
    });

    // 2. Listen to pending payouts
    const payoutsQuery = query(collection(db, 'payouts'), where('status', '==', 'pending'));
    const unsubPayouts = onSnapshot(payoutsQuery, (snapshot) => {
      const list: PayoutRequest[] = [];
      snapshot.forEach(doc => {
        list.push({ payoutId: doc.id, ...doc.data() } as PayoutRequest);
      });
      list.sort((a, b) => new Date(b.requestedAt).getTime() - new Date(a.requestedAt).getTime());
      setPendingPayouts(list);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'payouts');
    });

    // 3. Listen to all users
    const usersQuery = query(collection(db, 'users'));
    const unsubUsers = onSnapshot(usersQuery, (snapshot) => {
      const list: AppUser[] = [];
      snapshot.forEach(doc => {
        list.push({ userId: doc.id, ...doc.data() } as AppUser);
      });
      list.sort((a, b) => (b.balance || 0) - (a.balance || 0)); // Rank by balance
      setUsers(list);
      setLoading(false);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'users');
    });

    return () => {
      unsubApps();
      unsubPayouts();
      unsubUsers();
    };
  }, []);

  // Handle Post New Task
  const handlePostTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim() || !taskDesc.trim() || !taskDeadline) return;

    const amountNum = parseFloat(taskAmount);
    if (isNaN(amountNum) || amountNum <= 0) {
      setMessage({ text: 'Please enter a valid amount greater than 0৳.', type: 'error' });
      return;
    }

    setIsPostingTask(true);
    setMessage(null);

    try {
      const taskId = `task_${Date.now()}`;
      const taskRef = doc(db, 'tasks', taskId);

      const newTask: Task = {
        taskId,
        title: taskTitle.trim(),
        description: taskDesc.trim(),
        amount: amountNum,
        deadline: taskDeadline,
        category: taskCategory,
        status: 'available',
        createdAt: new Date().toISOString(),
        postedBy: auth.currentUser?.uid || 'admin'
      };

      await setDoc(taskRef, newTask);

      setMessage({ text: `Successfully posted Task: "${taskTitle}"!`, type: 'success' });
      // Reset form
      setTaskTitle('');
      setTaskDesc('');
      setTaskAmount('5');
      setTaskDeadline('');
    } catch (err) {
      console.error(err);
      setMessage({ text: 'Failed to post task. Check permissions.', type: 'error' });
    } finally {
      setIsPostingTask(false);
    }
  };

  // Handle Application Approval (Transaction for Absolute Financial Integrity)
  const handleApproveApp = async (app: TaskApplication) => {
    setProcessingId(app.applicationId);
    setMessage(null);

    try {
      const appRef = doc(db, 'applications', app.applicationId);
      const userRef = doc(db, 'users', app.userId);
      const taskRef = doc(db, 'tasks', app.taskId);

      await runTransaction(db, async (transaction) => {
        const userSnap = await transaction.get(userRef);
        const taskSnap = await transaction.get(taskRef);

        if (!userSnap.exists()) throw new Error('User profile not found');
        if (!taskSnap.exists()) throw new Error('Task not found');

        const currentBalance = userSnap.data().balance || 0;
        const currentCompletedCount = userSnap.data().completedTasksCount || 0;

        // 1. Update Application status
        transaction.update(appRef, {
          status: 'approved',
          adminNotes: notes[app.applicationId] || 'Great job! Earning approved.',
          reviewedAt: new Date().toISOString()
        });

        // 2. Increment User Profile Balance & completed count
        transaction.update(userRef, {
          balance: currentBalance + app.amount,
          completedTasksCount: currentCompletedCount + 1
        });

        // 3. Mark Task as Completed
        transaction.update(taskRef, {
          status: 'completed'
        });
      });

      setMessage({ text: `Approved task for ${app.userName}! Earning credited.`, type: 'success' });
      // Clear notes input for this item
      setNotes(prev => {
        const copy = { ...prev };
        delete copy[app.applicationId];
        return copy;
      });
    } catch (err) {
      console.error(err);
      setMessage({ text: 'Error approving application.', type: 'error' });
    } finally {
      setProcessingId(null);
    }
  };

  // Handle Application Rejection (Transaction to release task back to pool)
  const handleRejectApp = async (app: TaskApplication) => {
    setProcessingId(app.applicationId);
    setMessage(null);

    try {
      const appRef = doc(db, 'applications', app.applicationId);
      const taskRef = doc(db, 'tasks', app.taskId);

      await runTransaction(db, async (transaction) => {
        // 1. Update Application status
        transaction.update(appRef, {
          status: 'rejected',
          adminNotes: notes[app.applicationId] || 'Incomplete guidelines or insufficient proof.',
          reviewedAt: new Date().toISOString()
        });

        // 2. Release Task back to available so other people can apply!
        transaction.update(taskRef, {
          status: 'available',
          appliedBy: null
        });
      });

      setMessage({ text: `Rejected application for ${app.userName}. Task re-entered available pool.`, type: 'success' });
      setNotes(prev => {
        const copy = { ...prev };
        delete copy[app.applicationId];
        return copy;
      });
    } catch (err) {
      console.error(err);
      setMessage({ text: 'Error rejecting application.', type: 'error' });
    } finally {
      setProcessingId(null);
    }
  };

  // Handle Payout Release Confirmation
  const handleMarkPayoutPaid = async (payout: PayoutRequest) => {
    setProcessingId(payout.payoutId);
    setMessage(null);

    try {
      const payoutRef = doc(db, 'payouts', payout.payoutId);
      await updateDoc(payoutRef, {
        status: 'paid',
        paidAt: new Date().toISOString()
      });

      setMessage({ text: `Payout to bKash wallet (${payout.bKashNumber}) marked as PAID!`, type: 'success' });
    } catch (err) {
      console.error(err);
      setMessage({ text: 'Error marking payout as paid.', type: 'error' });
    } finally {
      setProcessingId(null);
    }
  };

  // Adjust balance directly (Admin superpower for disputes)
  const handleAdjustBalance = async (user: AppUser, increment: boolean) => {
    setMessage(null);
    try {
      const userRef = doc(db, 'users', user.userId);
      await runTransaction(db, async (transaction) => {
        const snap = await transaction.get(userRef);
        if (!snap.exists()) throw new Error('User not found');
        const current = snap.data().balance || 0;
        const delta = increment ? 5 : -5;
        const next = Math.max(0, current + delta);
        transaction.update(userRef, { balance: next });
      });
      setMessage({ text: `Adjusted balance of ${user.displayName}.`, type: 'success' });
    } catch (err) {
      console.error(err);
      setMessage({ text: 'Error adjusting balance.', type: 'error' });
    }
  };

  return (
    <div className="flex flex-col flex-1 pb-16">
      {/* Title Header */}
      <div className="bg-gradient-to-br from-[#006a4e] to-[#004d39] text-white px-5 py-6 font-sans relative overflow-hidden">
        <div className="flex items-center gap-2 relative z-10">
          <ShieldAlert className="text-white" size={24} />
          <div>
            <h2 className="font-serif font-black text-xl tracking-tight">Admin Headquarters</h2>
            <p className="text-[10px] text-emerald-250 font-mono mt-0.5 uppercase tracking-wider">Real-time TaskBazar Bangladesh Backend</p>
          </div>
        </div>
      </div>

      {/* Admin Tabs */}
      <div className="grid grid-cols-4 bg-gray-50 text-gray-500 text-[10px] font-bold uppercase tracking-wider text-center border-b border-gray-150 font-sans">
        <button 
          onClick={() => setActiveTab('post')}
          className={`py-3 flex flex-col items-center gap-1 border-b-2 transition-all cursor-pointer ${
            activeTab === 'post' ? 'border-[#006a4e] text-[#006a4e] bg-white' : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          <Plus size={14} />
          Post Task
        </button>
        <button 
          onClick={() => setActiveTab('applications')}
          className={`py-3 flex flex-col items-center gap-1 border-b-2 transition-all relative cursor-pointer ${
            activeTab === 'applications' ? 'border-[#006a4e] text-[#006a4e] bg-white' : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          <CheckSquare size={14} />
          Claims ({pendingApps.length})
          {pendingApps.length > 0 && (
            <span className="absolute top-1 right-2 bg-[#f42a41] text-white w-4 h-4 rounded-full flex items-center justify-center text-[8px] font-bold animate-pulse">
              {pendingApps.length}
            </span>
          )}
        </button>
        <button 
          onClick={() => setActiveTab('payouts')}
          className={`py-3 flex flex-col items-center gap-1 border-b-2 transition-all relative cursor-pointer ${
            activeTab === 'payouts' ? 'border-[#006a4e] text-[#006a4e] bg-white' : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          <DollarSign size={14} />
          Cashout ({pendingPayouts.length})
          {pendingPayouts.length > 0 && (
            <span className="absolute top-1 right-2 bg-[#f42a41] text-white w-4 h-4 rounded-full flex items-center justify-center text-[8px] font-bold">
              {pendingPayouts.length}
            </span>
          )}
        </button>
        <button 
          onClick={() => setActiveTab('users')}
          className={`py-3 flex flex-col items-center gap-1 border-b-2 transition-all cursor-pointer ${
            activeTab === 'users' ? 'border-[#006a4e] text-[#006a4e] bg-white' : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          <Users size={14} />
          Users ({users.length})
        </button>
      </div>

      <div className="px-5 mt-6 font-sans">
        {/* Alerts banner */}
        {message && (
          <div className={`p-3.5 mb-5 rounded-2xl border text-xs font-semibold ${
            message.type === 'success' 
              ? 'bg-[#006a4e]/5 border-[#006a4e]/10 text-[#006a4e]' 
              : 'bg-[#f42a41]/5 border-[#f42a41]/10 text-[#f42a41]'
          }`}>
            {message.text}
          </div>
        )}

        {/* LOADING STATE */}
        {loading && activeTab !== 'post' ? (
          <div className="flex flex-col items-center justify-center py-20 text-slate-400 gap-2">
            <Loader2 size={32} className="animate-spin text-[#006a4e]" />
            <span className="text-xs font-bold">Connecting Live Database...</span>
          </div>
        ) : (
          <>
            {/* TAB 1: POST TASK */}
            {activeTab === 'post' && (
              <form onSubmit={handlePostTask} className="bg-white rounded-3xl p-5 border border-gray-100 shadow-xs space-y-4">
                <h3 className="font-serif font-black text-[#006a4e] text-base">Launch New Campaign</h3>
                
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-1">Task Title</label>
                  <input 
                    type="text"
                    required
                    placeholder="e.g. Subscribe to TaskBazar YouTube Channel"
                    value={taskTitle}
                    onChange={(e) => setTaskTitle(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-gray-50/50 border border-gray-150 rounded-xl focus:outline-hidden focus:border-[#006a4e] focus:ring-1 focus:ring-[#006a4e]/10 focus:bg-white text-gray-900 font-medium"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-1">Earning (৳ BDT)</label>
                    <input 
                      type="number"
                      required
                      min="1"
                      placeholder="5"
                      value={taskAmount}
                      onChange={(e) => setTaskAmount(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-gray-50/50 border border-gray-150 rounded-xl focus:outline-hidden focus:border-[#006a4e] focus:ring-1 focus:ring-[#006a4e]/10 focus:bg-white text-gray-900 font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-1">Category</label>
                    <select 
                      value={taskCategory}
                      onChange={(e) => setTaskCategory(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-gray-50/50 border border-gray-150 rounded-xl focus:outline-hidden focus:border-[#006a4e] focus:ring-1 focus:ring-[#006a4e]/10 focus:bg-white text-gray-900 font-bold cursor-pointer"
                    >
                      {categories.map(c => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-1">Campaign Deadline</label>
                  <input 
                    type="date"
                    required
                    value={taskDeadline}
                    onChange={(e) => setTaskDeadline(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-gray-50/50 border border-gray-150 rounded-xl focus:outline-hidden focus:border-[#006a4e] focus:ring-1 focus:ring-[#006a4e]/10 focus:bg-white text-gray-900 font-medium"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-1">Task Guidelines & Guidelines</label>
                  <textarea 
                    required
                    rows={4}
                    placeholder="Step 1: Open Link&#10;Step 2: Take Screenshot of your action&#10;Step 3: Submit channel name as proof"
                    value={taskDesc}
                    onChange={(e) => setTaskDesc(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-gray-50/50 border border-gray-150 rounded-xl focus:outline-hidden focus:border-[#006a4e] focus:ring-1 focus:ring-[#006a4e]/10 focus:bg-white text-gray-900 font-medium leading-relaxed"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isPostingTask}
                  className="w-full bg-[#006a4e] hover:bg-[#004d39] disabled:bg-gray-100 disabled:text-gray-400 text-white font-bold py-3.5 rounded-xl text-xs tracking-wider uppercase transition-all duration-200 shadow-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-[#006a4e]/10"
                >
                  {isPostingTask ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                  <span>Publish Task to Market</span>
                </button>
              </form>
            )}

            {/* TAB 2: PENDING APPLICATIONS */}
            {activeTab === 'applications' && (
              <div className="space-y-4">
                {pendingApps.length === 0 ? (
                  <div className="text-center py-12 text-slate-400 bg-white border border-slate-100 rounded-2xl">
                    <CheckSquare size={32} className="mx-auto mb-2 opacity-30 text-emerald-600" />
                    <p className="text-xs font-bold">Clear queue! No pending tasks claims.</p>
                  </div>
                ) : (
                  pendingApps.map((app) => (
                    <div key={app.applicationId} className="bg-white rounded-2xl border border-slate-100 p-4 shadow-3xs space-y-3">
                      <div className="flex items-start justify-between border-b border-slate-50 pb-2">
                        <div>
                          <h4 className="font-extrabold text-slate-800 text-sm leading-tight">{app.taskTitle}</h4>
                          <p className="text-[10px] text-slate-400 mt-0.5">By {app.userName} ({app.userEmail.endsWith('@taskbazar.com') ? `Mobile: ${app.userEmail.split('@')[0]}` : app.userEmail})</p>
                        </div>
                        <span className="text-sm font-black text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-lg">
                          ৳{app.amount}
                        </span>
                      </div>

                      <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
                        <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Submitted Proof</span>
                        <p className="text-xs text-slate-700 mt-1 whitespace-pre-wrap leading-relaxed">{app.proofOfWork}</p>
                      </div>

                      {/* Notes / Feedback input */}
                      <div>
                        <input 
                          type="text"
                          placeholder="Feedback (e.g. Approved! / Image not clear, reject)"
                          value={notes[app.applicationId] || ''}
                          onChange={(e) => setNotes(prev => ({ ...prev, [app.applicationId]: e.target.value }))}
                          className="w-full px-3 py-1.5 text-xs bg-slate-50 border border-slate-100 rounded-lg focus:outline-hidden focus:border-emerald-500 focus:bg-white text-slate-800"
                        />
                      </div>

                      <div className="flex gap-2">
                        <button
                          onClick={() => handleRejectApp(app)}
                          disabled={processingId !== null}
                          className="flex-1 border border-rose-200 text-rose-600 hover:bg-rose-50 font-bold py-2 px-3 rounded-xl text-xs flex items-center justify-center gap-1 transition-all"
                        >
                          {processingId === app.applicationId ? <Loader2 size={12} className="animate-spin" /> : <X size={12} />}
                          <span>Reject</span>
                        </button>
                        <button
                          onClick={() => handleApproveApp(app)}
                          disabled={processingId !== null}
                          className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2 px-3 rounded-xl text-xs flex items-center justify-center gap-1 transition-all shadow-xs"
                        >
                          {processingId === app.applicationId ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
                          <span>Approve & Pay</span>
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* TAB 3: PAYOUT REQUESTS */}
            {activeTab === 'payouts' && (
              <div className="space-y-4">
                {pendingPayouts.length === 0 ? (
                  <div className="text-center py-12 text-slate-400 bg-white border border-slate-100 rounded-2xl">
                    <DollarSign size={32} className="mx-auto mb-2 opacity-30 text-rose-600" />
                    <p className="text-xs font-bold">No pending bKash payout requests.</p>
                  </div>
                ) : (
                  pendingPayouts.map((payout) => (
                    <div key={payout.payoutId} className="bg-white rounded-2xl border border-slate-100 p-4 shadow-3xs flex flex-col justify-between gap-4">
                      <div className="flex items-start justify-between">
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-black text-rose-600 uppercase">bKash Personal</span>
                            <span className="text-xs font-bold text-slate-800">{payout.bKashNumber}</span>
                          </div>
                          <p className="text-[10px] text-slate-400 mt-1">Requester: {payout.userName} ({payout.userEmail.endsWith('@taskbazar.com') ? `Mobile: ${payout.userEmail.split('@')[0]}` : payout.userEmail})</p>
                          <p className="text-[9px] text-slate-400">Requested: {new Date(payout.requestedAt).toLocaleString()}</p>
                        </div>
                        
                        <div className="text-right">
                          <span className="text-lg font-black text-slate-800">৳{payout.amount}</span>
                        </div>
                      </div>

                      <button
                        onClick={() => handleMarkPayoutPaid(payout)}
                        disabled={processingId !== null}
                        className="w-full bg-rose-600 hover:bg-rose-700 text-white text-xs font-black py-2.5 px-4 rounded-xl flex items-center justify-center gap-1.5 shadow-xs uppercase tracking-wider transition-all"
                      >
                        {processingId === payout.payoutId ? <Loader2 size={12} className="animate-spin" /> : <Smartphone size={13} />}
                        <span>Confirm Paid via bKash</span>
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* TAB 4: USER MANAGEMENT */}
            {activeTab === 'users' && (
              <div className="space-y-3">
                {users.map((u) => (
                  <div key={u.userId} className="bg-white rounded-2xl border border-slate-100 p-4 shadow-3xs space-y-2">
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <h4 className="font-bold text-slate-800 text-sm leading-tight">{u.displayName}</h4>
                          {u.isAdmin && (
                            <span className="text-[8px] font-black bg-rose-600 text-white px-1.5 py-0.5 rounded-sm uppercase tracking-wider">
                              Admin
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] text-slate-400">{u.email.endsWith('@taskbazar.com') ? `Mobile: ${u.email.split('@')[0]}` : u.email}</p>
                        {u.bKashNumber && (
                          <p className="text-[10px] text-slate-500 font-mono mt-0.5">📱 bKash: {u.bKashNumber}</p>
                        )}
                      </div>

                      <div className="text-right">
                        <div className="text-sm font-black text-emerald-600">৳{u.balance || 0}</div>
                        <span className="text-[9px] text-slate-400 font-semibold">{u.completedTasksCount || 0} completed</span>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-50 flex items-center justify-between gap-2">
                      <span className="text-[9px] text-slate-400 font-semibold">Quick balance adjustment (৳5):</span>
                      <div className="flex gap-1.5">
                        <button 
                          onClick={() => handleAdjustBalance(u, false)}
                          className="bg-slate-100 hover:bg-slate-200 text-slate-600 font-extrabold px-2 py-0.5 text-xs rounded-lg transition-colors"
                        >
                          -5৳
                        </button>
                        <button 
                          onClick={() => handleAdjustBalance(u, true)}
                          className="bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-extrabold px-2 py-0.5 text-xs rounded-lg transition-colors"
                        >
                          +5৳
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
