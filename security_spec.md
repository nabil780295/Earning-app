# Security Specification for TaskBazar

This document details the security specification, data invariants, threat model ("Dirty Dozen" payloads), and Firestore Rules validation logic.

## 1. Data Invariants
1. **Financial Integrity**: A user's balance can only be increased via admin approval of a task application, and decreased via a payout request.
2. **Double Payout Prevention**: A user cannot request a payout of more than their current balance. When a payout is requested, their in-app balance must be deducted by the requested amount atomically.
3. **Application Uniqueness**: A user can only apply once to any given task. This is physicalized by using `$(userId)_$(taskId)` as the Application Document ID.
4. **Task Exclusive Access**: When a task's status changes from "available" to "taken", the `appliedBy` field must match the applicant's UID, and an Application document must be atomically created.
5. **No Self-Promoting Admins**: Standard users cannot modify their own `isAdmin` flag, nor can they set it to `true` during registration, unless they match the bootstrapped admin email `nabil780295@gmail.com`.

## 2. The "Dirty Dozen" Threat Payloads
Here are 12 malicious payloads designed to test and break our security rules. All of these must be rejected with `PERMISSION_DENIED`.

1. **Self-Elevated Admin Profile**: Registering a user profile with `isAdmin: true` by a non-admin email.
2. **Direct Balance Injection**: Updating own profile to increment `balance` directly from client.
3. **Task Creation by Client**: A non-admin user trying to post a task via `addDoc(collection(db, 'tasks'), ...)`.
4. **Task Hijack**: Overwriting `appliedBy` on a task that is already "taken" by another user.
5. **Double Application**: Creating a second application for the same task (bypassed ID uniqueness if we don't enforce `applicationId == userId + "_" + taskId`).
6. **Phantom Application**: Creating a task application without transitioning the actual task status to "taken".
7. **Negative Payout Request**: Submitting a payout request with a negative or zero amount (e.g., `-100৳` or `0৳`) to try and inject balance.
8. **Under-Threshold Payout**: Submitting a payout request for `10৳` when minimum is `20৳`.
9. **Exceeded Balance Withdrawal**: Requesting a payout of `50৳` when user balance is only `15৳`.
10. **Admin Approval Bypass**: A regular user updating their own application status to `approved`.
11. **Task Payout Over-approval**: Approving an application but not setting the task status to `completed`, allowing it to be re-approved.
12. **Malicious ID Injection**: Creating a task or application with a 1MB string or containing script tags as the ID (prevented by `isValidId()`).

## 3. Firestore Rules

Let's write the complete ruleset directly.
