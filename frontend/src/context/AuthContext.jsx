import {
  createContext,
  useState,
  useContext,
  useEffect,
  useCallback,
} from "react";
import { API_BASE_PATH } from "../services/api";

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => {
    const storedUser = sessionStorage.getItem("user");
    if (storedUser) {
      try {
        return JSON.parse(storedUser);
      } catch {
        sessionStorage.removeItem("user");
      }
    }
    return null;
  });
  const [loading, setLoading] = useState(true);

  // ===== CENTRALIZED PLAN STATE =====
  // Single source of truth for the active plan across the entire app
  const [activePlan, setActivePlanState] = useState(null);

  const expireSubscriptionOnBackend = useCallback(async () => {
    try {
      const storedUser = sessionStorage.getItem("user");
      if (!storedUser) return;
      const parsed = JSON.parse(storedUser);
      if (!parsed?.token) return;

      const updatedLocal = {
        ...parsed,
        subscription: "free",
        planActivatedAt: null,
        planExpiry: null,
      };
      sessionStorage.setItem("user", JSON.stringify(updatedLocal));
      setUser(updatedLocal);

      await fetch(`${API_BASE_PATH}/auth/profile`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${parsed.token}`,
        },
        body: JSON.stringify({ subscription: "free" }),
      });
    } catch (err) {
      console.error("[AuthContext] Failed to sync expired plan:", err);
    }
  }, []);

  // Check and validate the plan from sessionStorage
  const checkPlanStatus = useCallback(() => {
    try {
      const savedPlan = sessionStorage.getItem("activePlan");
      if (savedPlan && savedPlan !== "null" && savedPlan !== "undefined") {
        const planData = JSON.parse(savedPlan);
        if (planData && planData.expiryDate) {
          const now = Date.now();
          if (now < Number(planData.expiryDate)) {
            setActivePlanState(planData);
            return;
          }
          // Plan expired — clear locally AND sync free tier to backend
          sessionStorage.removeItem("activePlan");
          setActivePlanState(null);
          expireSubscriptionOnBackend();
          return;
        }
      }
      setActivePlanState(null);
    } catch (e) {
      console.error("[AuthContext] Plan parsing error:", e);
      sessionStorage.removeItem("activePlan");
      setActivePlanState(null);
    }
  }, [expireSubscriptionOnBackend]);

  // Wrapper that also persists to sessionStorage
  const setActivePlan = useCallback((plan) => {
    if (plan) {
      sessionStorage.setItem("activePlan", JSON.stringify(plan));
    } else {
      sessionStorage.removeItem("activePlan");
    }
    setActivePlanState(plan);
  }, []);

  // Helper to sync plan state based on the user's subscription data
  const syncPlanFromUser = useCallback((userData) => {
    const subscription = userData?.subscription;

    // If subscription is free or missing, clear any active plan
    if (!subscription || subscription === "free") {
      sessionStorage.removeItem("activePlan");
      setActivePlanState(null);
      return;
    }

    const backendExpiry = userData?.planExpiry ? Number(userData.planExpiry) : null;
    if (backendExpiry && Date.now() >= backendExpiry) {
      sessionStorage.removeItem("activePlan");
      setActivePlanState(null);
      return;
    }

    const savedPlan = sessionStorage.getItem("activePlan");
    let existingExpiry = null;
    let existingActivation = null;
    if (savedPlan && savedPlan !== "null" && savedPlan !== "undefined") {
      try {
        const parsed = JSON.parse(savedPlan);
        if (parsed?.id === subscription && parsed?.expiryDate) {
          existingExpiry = Number(parsed.expiryDate);
          existingActivation = parsed.activationDate ? Number(parsed.activationDate) : null;
        }
      } catch {
        // Ignore corrupt savedPlan
      }
    }

    const expiryDate =
      backendExpiry || existingExpiry || Date.now() + 30 * 24 * 60 * 60 * 1000;

    if (Date.now() >= expiryDate) {
      sessionStorage.removeItem("activePlan");
      setActivePlanState(null);
      return;
    }

    const syncedPlan = {
      id: subscription,
      name: subscription.charAt(0).toUpperCase() + subscription.slice(1),
      activationDate:
        (userData?.planActivatedAt ? Number(userData.planActivatedAt) : null) ||
        existingActivation ||
        Date.now(),
      expiryDate,
      status: "active",
    };
    sessionStorage.setItem("activePlan", JSON.stringify(syncedPlan));
    setActivePlanState(syncedPlan);
  }, []);

  // Auto-sync user profile from backend on mount, then sync plan
  useEffect(() => {
    const syncUserProfile = async () => {
      try {
        // Clear legacy local storage to force session-only behavior
        localStorage.removeItem("user");
        localStorage.removeItem("activePlan");

        const storedUser = sessionStorage.getItem("user");
        if (!storedUser) {
          setLoading(false);
          return;
        }

        const cachedUser = JSON.parse(storedUser);
        if (!cachedUser?.token) {
          setLoading(false);
          return;
        }

        // Fetch latest user data from backend
        const response = await fetch(`${API_BASE_PATH}/auth/me`, {
          headers: {
            Authorization: `Bearer ${cachedUser.token}`,
          },
        });

        if (response.ok) {
          const freshData = await response.json();
          const merged = {
            ...cachedUser,
            ...freshData,
            token: cachedUser.token,
          };
          sessionStorage.setItem("user", JSON.stringify(merged));
          setUser(merged);

          // After syncing user, sync plan status based on fresh subscription data
          syncPlanFromUser(merged);
        } else {
          // Even if backend sync fails, still load plan from sessionStorage
          checkPlanStatus();
        }
      } catch (err) {
        console.error("[AuthContext] Profile sync error:", err);
        checkPlanStatus();
      } finally {
        setLoading(false);
      }
    };

    syncUserProfile();
  }, [checkPlanStatus, syncPlanFromUser]);

  const login = (userData) => {
    sessionStorage.setItem("user", JSON.stringify(userData));
    setUser(userData);
    syncPlanFromUser(userData);
  };

  const updateUser = useCallback(
    (userData) => {
      const storedUser = sessionStorage.getItem("user");
      const base = user || (storedUser ? JSON.parse(storedUser) : {});
      const updated = { ...base, ...userData };
      sessionStorage.setItem("user", JSON.stringify(updated));
      setUser(updated);
      syncPlanFromUser(updated);
    },
    [user, syncPlanFromUser]
  );

  const cancelPlan = useCallback(async () => {
    const storedUser = sessionStorage.getItem("user");
    const parsed = storedUser ? JSON.parse(storedUser) : null;
    const token = parsed?.token || user?.token;
    if (!token) {
      throw new Error("You must be logged in to cancel your plan.");
    }

    const response = await fetch(`${API_BASE_PATH}/auth/profile`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ subscription: "free" }),
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(errData.message || "Failed to cancel subscription.");
    }

    const updatedUser = await response.json();
    const mergedUser = { ...parsed, ...updatedUser, token: updatedUser.token || token };
    sessionStorage.setItem("user", JSON.stringify(mergedUser));
    sessionStorage.removeItem("activePlan");
    setUser(mergedUser);
    setActivePlanState(null);
    return mergedUser;
  }, [user]);

  const logout = () => {
    sessionStorage.removeItem("user");
    sessionStorage.removeItem("activePlan");
    setUser(null);
    setActivePlanState(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        login,
        logout,
        updateUser,
        loading,
        activePlan,
        setActivePlan,
        checkPlanStatus,
        cancelPlan,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
