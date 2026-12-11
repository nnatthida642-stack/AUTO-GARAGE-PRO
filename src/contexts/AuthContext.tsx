import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, signInWithGoogle, signOutAccount, testConnection } from '../lib/firebase';
import { hasRolePermission } from '../lib/constants';
import { ensureInitialBootstrap, getCollectionDoc, listCollectionDocs } from '../services/firestoreService';
import type { Branch, MenuId, Organization, PermissionAction, UserAccount } from '../types/garage';

interface SystemSettingsDoc {
  id: string;
  organizationId: string;
  branchId: string;
  vatRate: number;
  defaultWarrantyMonths: number;
  dateCalendar: 'BE' | 'AD';
  documentFooterNote?: string;
}

interface AuthContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  userProfile: UserAccount | null;
  organization: Organization | null;
  branches: Branch[];
  activeBranchId: string;
  setActiveBranchId: (branchId: string) => void;
  settings: SystemSettingsDoc | null;
  isOfflineBackend: boolean;
  authError: string | null;
  loginWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  refreshContext: () => Promise<void>;
  can: (menu: MenuId, action?: PermissionAction) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserAccount | null>(null);
  const [organization, setOrganization] = useState<Organization | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [activeBranchId, setActiveBranchId] = useState<string>('all');
  const [settings, setSettings] = useState<SystemSettingsDoc | null>(null);
  const [isOfflineBackend, setIsOfflineBackend] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const hydrateUser = useCallback(async (user: User | null) => {
    if (!user) {
      setUserProfile(null);
      setOrganization(null);
      setBranches([]);
      setSettings(null);
      setAuthReady(true);
      return;
    }

    try {
      setAuthError(null);
      const { userProfile: profile, organization: org, branches: brs } = await ensureInitialBootstrap(user);
      const isBootstrapEmail = (user.email || '').toLowerCase() === 'nnatthida642@gmail.com';
      const resolvedProfile: UserAccount = isBootstrapEmail
        ? {
            ...profile,
            role: 'super_admin',
            status: 'active',
            branchId: 'all',
          }
        : profile;
      setUserProfile(resolvedProfile);
      setOrganization(org);
      setBranches(brs);

      if (resolvedProfile.branchId && resolvedProfile.branchId !== 'all') {
        setActiveBranchId(resolvedProfile.branchId);
      } else {
        setActiveBranchId('all');
      }

      if (resolvedProfile.role !== 'customer') {
        const settingDoc = await getCollectionDoc<SystemSettingsDoc>('system_settings', 'default');
        setSettings(settingDoc);
      }
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'ไม่สามารถโหลดข้อมูลผู้ใช้งานได้';
      setAuthError(raw);
    } finally {
      setAuthReady(true);
    }
  }, []);

  useEffect(() => {
    testConnection().then((res) => {
      if (!res.online) setIsOfflineBackend(true);
    });

    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      void hydrateUser(user);
    });
    return unsub;
  }, [hydrateUser]);

  const loginWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'การเข้าสู่ระบบด้วย Google ไม่สำเร็จ';
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      const msg = raw.includes('auth/unauthorized-domain')
        ? `auth/unauthorized-domain: โดเมน "${host}" ยังไม่ได้รับอนุญาตใน Firebase Authentication กรุณาเพิ่มโดเมนนี้ใน Firebase Console > Authentication > Settings > Authorized domains`
        : raw;
      setAuthError(msg);
      throw err;
    }
  }, []);

  const logout = useCallback(async () => {
    await signOutAccount();
  }, []);

  const refreshContext = useCallback(async () => {
    if (!firebaseUser || !userProfile) return;
    const orgId = userProfile.organizationId;
    const [org, brs, sys] = await Promise.all([
      getCollectionDoc<Organization>('organizations', orgId),
      userProfile.role !== 'customer' ? listCollectionDocs<Branch>('branches', orgId, [], 30) : Promise.resolve([]),
      userProfile.role !== 'customer' ? getCollectionDoc<SystemSettingsDoc>('system_settings', 'default') : Promise.resolve(null),
    ]);
    if (org) setOrganization(org);
    setBranches(brs);
    if (sys) setSettings(sys);
  }, [firebaseUser, userProfile]);

  const can = useCallback(
    (menu: MenuId, action: PermissionAction = 'view'): boolean => {
      if (!userProfile || userProfile.status !== 'active') return false;
      return hasRolePermission(userProfile.role, menu, action);
    },
    [userProfile],
  );

  return (
    <AuthContext.Provider
      value={{
        authReady,
        firebaseUser,
        userProfile,
        organization,
        branches,
        activeBranchId,
        setActiveBranchId,
        settings,
        isOfflineBackend,
        authError,
        loginWithGoogle,
        logout,
        refreshContext,
        can,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
