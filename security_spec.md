# Security Specification & Threat Model

## 1. Data Invariants
1. A user cannot read subjects, files, messages, calls, or the student directory until they have a verified Google email, are not in `removed/{uid}`, and have saved their `students/{uid}` registration document.
2. One phone number per account: registering a phone number requires creating `phone_index/{normalizedPhone}` owned by `request.auth.uid` if it does not already exist.
3. Students can update ONLY `name`, `photoUrl`, and `updatedAt` on their own `students/{uid}` document. Roll number, enrollment number, phone, email, and `isCallBlocked` can only be modified by an admin.
4. Only admins (`isAdmin()`) can create, rename, or delete subjects, edit `settings/public`, read/write `settings/groupKey`, manage `admins`, read `activity`, or manage `removed`.
5. `settings/groupKey` stores only a salted SHA-256 hash and is never readable by non-admin students.
6. Any active student can upload files/photos/HTTPS links to an existing subject (`uploaderUid == request.auth.uid`), and students can delete only their own uploads; admins can delete any upload.
7. Web links in subjects must strictly begin with `https://` (blocking `javascript:` or `http:`).
8. Removed students (`exists(/databases/.../removed/{uid})`) lose all read/write access immediately across all collections.
9. Call-blocked students (`isCallBlocked == true`) cannot initiate new `calls`.

## 2. Dirty Dozen Adversarial Payloads
1. **Unverified Email Spoof**: Token has `email: "solankidhruv7980@gmail.com"` with `email_verified: false` attempting admin write to `settings/public` -> DENIED.
2. **Student Reads Group Key Hash**: Student reads `settings/groupKey` -> DENIED.
3. **Student Creates Subject**: Non-admin student attempts `create` on `subjects/sub1` -> DENIED.
4. **Student Edits Locked Fields**: Student updates `rollNumber` or `isCallBlocked` on `students/{uid}` -> DENIED.
5. **Shadow Ghost Field**: Student creates `students/{uid}` with extra field `isAdmin: true` -> DENIED.
6. **Duplicate Phone Hijack**: Student B attempts `create` on `phone_index/9876543210` already owned by Student A -> DENIED.
7. **Orphan File Upload**: Student uploads file to non-existent subject `subjects/nonexistent/files/f1` -> DENIED.
8. **XSS Web Link**: Student creates link file with `url: "javascript:alert(1)"` -> DENIED.
9. **Delete Other Student's File**: Student A attempts `delete` on `subjects/s1/files/f2` where `uploaderUid == Student B` -> DENIED.
10. **Removed Student Reads Chat**: User present in `removed/{uid}` attempts `list` on `messages` -> DENIED.
11. **Student Reads Activity Feed**: Non-admin student attempts `list` on `activity` -> DENIED.
12. **Call-Blocked User Starts Call**: Student with `isCallBlocked: true` attempts `create` on `calls/c1` -> DENIED.
