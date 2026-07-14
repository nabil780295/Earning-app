export interface AppUser {
  userId: string;
  email: string;
  displayName: string;
  photoURL?: string;
  balance: number; // in BDT (৳)
  completedTasksCount: number;
  createdAt: string;
  isAdmin: boolean;
  bKashNumber?: string;
  password?: string;
}

export interface Task {
  taskId: string;
  title: string;
  description: string;
  amount: number; // in BDT (৳)
  deadline: string;
  category: string;
  status: 'available' | 'taken' | 'completed';
  createdAt: string;
  postedBy: string;
  appliedBy?: string;
}

export interface TaskApplication {
  applicationId: string; // auth.uid + "_" + taskId
  taskId: string;
  taskTitle: string;
  amount: number;
  userId: string;
  userEmail: string;
  userName: string;
  status: 'pending' | 'approved' | 'rejected';
  submittedAt: string;
  proofOfWork: string;
  adminNotes?: string;
  reviewedAt?: string;
}

export interface PayoutRequest {
  payoutId: string;
  userId: string;
  userEmail: string;
  userName: string;
  amount: number;
  bKashNumber: string;
  status: 'pending' | 'paid';
  requestedAt: string;
  paidAt?: string;
}
