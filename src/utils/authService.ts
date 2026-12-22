import {
  doc,
  getDoc,
  setDoc,
  writeBatch,
  runTransaction,
  onSnapshot,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  AcademicYear,
  GradebookStructure,
  AllGradesStore,
  StudentNote,
  WeeklyScheduleStore,
  ExamPaper,
  UserAccount,
  UserSession,
  CloudGradebookData,
} from '../types';
import { secureStorage } from './secureStorage';

export const STORAGE_KEY_USER_SESSION = 'teacher_gradebook_user_session_v1';

// Normalize Eastern Arabic numbers (٠-٩) to standard English numbers (0-9)
export function normalizeAlphanumeric(str: string): string {
  const easternToWestern: Record<string, string> = {
    '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
    '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  };
  return str.replace(/[٠-٩]/g, (d) => easternToWestern[d] || d);
}

// Hash password with SHA-256 and unique user salt
export async function hashPassword(password: string, username: string): Promise<string> {
  const normalizedUser = normalizeAlphanumeric(username.trim()).toLowerCase();
  const salt = `iraq_gradebook_salt_${normalizedUser}_2026`;
  const encoder = new TextEncoder();
  const data = encoder.encode(password + salt);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Validation helpers
export function validateUsername(username: string): { isValid: boolean; error?: string } {
  const normalized = normalizeAlphanumeric(username.trim());
  if (!normalized) {
    return { isValid: false, error: 'يرجى إدخال اسم المستخدم' };
  }
  if (normalized.length < 3 || normalized.length > 25) {
    return { isValid: false, error: 'يجب أن يكون اسم المستخدم بين 3 و 25 حرفاً' };
  }
  // English letters, numbers and underscore only
  const regex = /^[a-zA-Z0-9_]+$/;
  if (!regex.test(normalized)) {
    return { isValid: false, error: 'يجب أن يحتوي اسم المستخدم على أحرف إنجليزية وأرقام فقط دون مسافات' };
  }
  return { isValid: true };
}

export function validatePassword(password: string): { isValid: boolean; error?: string } {
  const normalized = normalizeAlphanumeric(password);
  if (!normalized) {
    return { isValid: false, error: 'يرجى إدخال الرمز السري' };
  }
  if (normalized.length < 4 || normalized.length > 40) {
    return { isValid: false, error: 'يجب أن يتكون الرمز من 4 خانات على الأقل' };
  }
  const regex = /^[a-zA-Z0-9_@$#%*!&+-]+$/;
  if (!regex.test(normalized)) {
    return { isValid: false, error: 'يجب أن يتكون الرمز من أحرف إنجليزية أو أرقام ورموز قياسية فقط' };
  }
  return { isValid: true };
}

export interface SignUpParams {
  displayName: string;
  username: string;
  password: string;
  currentLocalData: {
    years: AcademicYear[];
    structure: GradebookStructure;
    sectionStructures?: Record<string, GradebookStructure>;
    scores: AllGradesStore;
    studentNotes: StudentNote[];
    weeklySchedule?: WeeklyScheduleStore;
    examPapers?: ExamPaper[];
  };
}

/**
 * Sign up a new user, reserving unique username and immediately
 * preserving existing local data onto the new account so no work is lost.
 */
export async function signUpUser(params: SignUpParams): Promise<{
  user: UserAccount;
  session: UserSession;
}> {
  const { displayName, username, password, currentLocalData } = params;

  const trimmedName = displayName.trim();
  if (!trimmedName) {
    throw new Error('يرجى كتابة الاسم الكامل للمدرس');
  }

  const uVal = validateUsername(username);
  if (!uVal.isValid) {
    throw new Error(uVal.error);
  }

  const pVal = validatePassword(password);
  if (!pVal.isValid) {
    throw new Error(pVal.error);
  }

  const normalizedUsername = normalizeAlphanumeric(username.trim()).toLowerCase();
  const usernameDocRef = doc(db, 'usernames', normalizedUsername);

  // Check if username is already reserved
  try {
    const existingUsernameSnap = await getDoc(usernameDocRef);
    if (existingUsernameSnap.exists()) {
      throw new Error('اسم المستخدم محجوز بالفعل، يرجى اختيار اسم مستخدم آخر');
    }
  } catch (err: any) {
    if (err.message && err.message.includes('محجوز بالفعل')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.GET, `usernames/${normalizedUsername}`);
  }

  // Generate unique UID
  const uid = 'usr_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  const now = new Date().toISOString();
  const passwordHash = await hashPassword(password, normalizedUsername);

  // Sanitize payloads to guarantee zero undefined properties in Firestore
  const cleanYears = JSON.parse(JSON.stringify(currentLocalData.years || []));
  const cleanStructure = JSON.parse(JSON.stringify(currentLocalData.structure || {}));
  const cleanSectionStructures = JSON.parse(JSON.stringify(currentLocalData.sectionStructures || {}));
  const cleanScores = JSON.parse(JSON.stringify(currentLocalData.scores || {}));
  const cleanNotes = JSON.parse(JSON.stringify(currentLocalData.studentNotes || []));
  const cleanSchedule = JSON.parse(JSON.stringify(currentLocalData.weeklySchedule || {}));
  const cleanExamPapers = JSON.parse(JSON.stringify(currentLocalData.examPapers || []));

  const userAccount: UserAccount = {
    uid,
    displayName: trimmedName,
    username: normalizeAlphanumeric(username.trim()),
    createdAt: now,
    updatedAt: now,
  };

  const cloudData: CloudGradebookData = {
    uid,
    years: cleanYears,
    structure: cleanStructure,
    sectionStructures: cleanSectionStructures,
    scores: cleanScores,
    studentNotes: cleanNotes,
    weeklySchedule: cleanSchedule,
    examPapers: cleanExamPapers,
    updatedAt: now,
  };

  try {
    const batch = writeBatch(db);

    // 1. Reserve username
    batch.set(usernameDocRef, {
      uid,
      username: username.trim(),
      createdAt: now,
    });

    // 2. Create user profile
    const userDocRef = doc(db, 'users', uid);
    batch.set(userDocRef, {
      uid,
      displayName: trimmedName,
      username: username.trim(),
      passwordHash,
      createdAt: now,
      updatedAt: now,
    });

    // 3. Save existing local data immediately to this user's cloud account
    const dataDocRef = doc(db, 'user_data', uid);
    batch.set(dataDocRef, cloudData);

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
  }

  const session: UserSession = {
    uid,
    displayName: trimmedName,
    username: username.trim(),
    loggedAt: now,
  };

  // Save session locally
  secureStorage.setItem(STORAGE_KEY_USER_SESSION, session);

  return { user: userAccount, session };
}

/**
 * Sign in an existing user with username and password,
 * fetching their cloud-saved records to restore on this device.
 */
export async function signInUser(
  username: string,
  password: string
): Promise<{
  user: UserAccount;
  session: UserSession;
  cloudData: CloudGradebookData | null;
}> {
  const uVal = validateUsername(username);
  if (!uVal.isValid) {
    throw new Error(uVal.error);
  }

  if (!password) {
    throw new Error('يرجى إدخال الرمز السري');
  }

  const normalizedUsername = normalizeAlphanumeric(username.trim()).toLowerCase();
  const usernameDocRef = doc(db, 'usernames', normalizedUsername);

  let usernameData: { uid: string; username: string } | null = null;
  try {
    const snap = await getDoc(usernameDocRef);
    if (!snap.exists()) {
      throw new Error('اسم المستخدم غير مسجل، يرجى التأكد منه أو إنشاء حساب جديد');
    }
    usernameData = snap.data() as any;
  } catch (err: any) {
    if (err.message && err.message.includes('غير مسجل')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.GET, `usernames/${normalizedUsername}`);
  }

  if (!usernameData || !usernameData.uid) {
    throw new Error('تعذر العثور على حساب هذا المستخدم');
  }

  const uid = usernameData.uid;
  const userDocRef = doc(db, 'users', uid);

  let userProfile: any = null;
  try {
    const userSnap = await getDoc(userDocRef);
    if (!userSnap.exists()) {
      throw new Error('بيانات المستخدم غير متوفرة');
    }
    userProfile = userSnap.data();
  } catch (err: any) {
    if (err.message && err.message.includes('غير متوفرة')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.GET, `users/${uid}`);
  }

  // Verify password hash
  const computedHash = await hashPassword(password, normalizedUsername);
  if (computedHash !== userProfile.passwordHash) {
    throw new Error('الرمز السري غير صحيح، يرجى التأكد والمحاولة مجدداً');
  }

  // Fetch user gradebook data from cloud
  let cloudData: CloudGradebookData | null = null;
  try {
    const dataDocRef = doc(db, 'user_data', uid);
    const dataSnap = await getDoc(dataDocRef);
    if (dataSnap.exists()) {
      cloudData = dataSnap.data() as CloudGradebookData;
    }
  } catch (err) {
    console.warn('Could not fetch cloud data during login:', err);
  }

  const now = new Date().toISOString();
  const userAccount: UserAccount = {
    uid,
    displayName: userProfile.displayName || usernameData.username,
    username: usernameData.username,
    createdAt: userProfile.createdAt || now,
    updatedAt: userProfile.updatedAt || now,
  };

  const session: UserSession = {
    uid,
    displayName: userAccount.displayName,
    username: userAccount.username,
    loggedAt: now,
  };

  secureStorage.setItem(STORAGE_KEY_USER_SESSION, session);

  return { user: userAccount, session, cloudData };
}

/**
 * Synchronize current teacher data to Firestore cloud
 */
export async function syncUserDataToCloud(
  uid: string,
  data: {
    years: AcademicYear[];
    structure: GradebookStructure;
    sectionStructures?: Record<string, GradebookStructure>;
    scores: AllGradesStore;
    studentNotes: StudentNote[];
    weeklySchedule?: WeeklyScheduleStore;
    examPapers?: ExamPaper[];
  }
): Promise<{ success: boolean; updatedAt: string }> {
  const now = new Date().toISOString();
  const cleanYears = JSON.parse(JSON.stringify(data.years || []));
  const cleanStructure = JSON.parse(JSON.stringify(data.structure || {}));
  const cleanSectionStructures = JSON.parse(JSON.stringify(data.sectionStructures || {}));
  const cleanScores = JSON.parse(JSON.stringify(data.scores || {}));
  const cleanNotes = JSON.parse(JSON.stringify(data.studentNotes || []));
  const cleanSchedule = JSON.parse(JSON.stringify(data.weeklySchedule || {}));
  const cleanExamPapers = JSON.parse(JSON.stringify(data.examPapers || []));

  const payload: CloudGradebookData = {
    uid,
    years: cleanYears,
    structure: cleanStructure,
    sectionStructures: cleanSectionStructures,
    scores: cleanScores,
    studentNotes: cleanNotes,
    weeklySchedule: cleanSchedule,
    examPapers: cleanExamPapers,
    updatedAt: now,
  };

  // Guard Firestore 1MB single-document limit (~960KB safety cap)
  const approxBytes = JSON.stringify(payload).length;
  if (approxBytes > 960000) {
    throw new Error('CLOUD_DOC_SIZE_LIMIT_EXCEEDED');
  }

  try {
    const dataDocRef = doc(db, 'user_data', uid);
    await setDoc(dataDocRef, payload, { merge: true });
    return { success: true, updatedAt: now };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `user_data/${uid}`);
  }
}

/**
 * Fetch latest user gradebook data directly from Firestore
 */
export async function fetchLatestUserData(uid: string): Promise<CloudGradebookData | null> {
  const path = `user_data/${uid}`;
  try {
    const dataDocRef = doc(db, 'user_data', uid);
    const snap = await getDoc(dataDocRef);
    if (snap.exists()) {
      return snap.data() as CloudGradebookData;
    }
    return null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

/**
 * Subscribe to real-time changes on user's cloud gradebook data.
 * When Device A saves or edits scores, Device B receives the update immediately.
 */
export function subscribeToUserData(
  uid: string,
  onData: (data: CloudGradebookData) => void,
  onError?: (err: unknown) => void
): () => void {
  const path = `user_data/${uid}`;
  const dataDocRef = doc(db, 'user_data', uid);

  const unsubscribe = onSnapshot(
    dataDocRef,
    (snapshot) => {
      // Ignore local optimistic writes so they never echo back into sync loops on weak networks
      if (snapshot.metadata.hasPendingWrites) {
        return;
      }
      if (snapshot.exists()) {
        const data = snapshot.data() as CloudGradebookData;
        onData(data);
      }
    },
    (error) => {
      console.warn('Real-time gradebook listener error:', error);
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (handled) {
        if (onError) {
          onError(handled);
        }
      }
    }
  );

  return unsubscribe;
}

/**
 * Retrieve current logged-in user session from local secure storage
 */
export function getCurrentUserSession(): UserSession | null {
  return secureStorage.getItem<UserSession | null>(STORAGE_KEY_USER_SESSION, null);
}

/**
 * Sign out user locally
 */
export function signOutUser(): void {
  secureStorage.removeItem(STORAGE_KEY_USER_SESSION);
}

