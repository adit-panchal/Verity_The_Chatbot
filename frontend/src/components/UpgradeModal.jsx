import React, { useState, useEffect, useRef } from "react";
import {
  Check,
  X,
  Zap,
  Crown,
  Building,
  Star,
  CreditCard,
  Lock,
  ShieldCheck,
  AlertCircle,
  Clock,
  ArrowRight,
  ShieldAlert,
  User,
  Calendar,
} from "lucide-react";
import { useLanguage } from "../context/LanguageContext";
import { useAuth } from "../context/AuthContext";
import { API_BASE_PATH } from "../services/api";
import "../styles/UpgradeModal.css";

const UpgradeModal = ({ isOpen, onClose }) => {
  const { t } = useLanguage();
  const { updateUser, activePlan, setActivePlan, checkPlanStatus, cancelPlan } =
    useAuth();
  const modalRef = useRef(null);

  // State Management
  const [step, setStep] = useState("plans"); // 'plans' or 'payment' or 'success' or 'canceled'
  const [selectedPlan, setSelectedPlan] = useState(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isCanceling, setIsCanceling] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelError, setCancelError] = useState("");
  const [paymentError, setPaymentError] = useState("");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const isBusyRef = useRef(false);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    isBusyRef.current = isProcessing || isCanceling;
  }, [isProcessing, isCanceling]);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Form State
  const [formData, setFormData] = useState({
    cardHolder: "",
    cardNumber: "",
    expiry: "",
    cvv: "",
  });
  const [formErrors, setFormErrors] = useState({});

  // Re-check plan status and live-tick countdown while modal is open
  useEffect(() => {
    if (!isOpen) return;
    checkPlanStatus();
    const interval = setInterval(() => {
      setNowMs(Date.now());
      checkPlanStatus();
    }, 1000);
    return () => clearInterval(interval);
  }, [isOpen, checkPlanStatus]);

  const getPlanCountdown = (planObj) => {
    if (!planObj || !planObj.expiryDate) {
      return {
        daysLeft: 30,
        hoursLeft: 0,
        minutesLeft: 0,
        secondsLeft: 0,
        totalDays: 30,
        percentLeft: 100,
        expiresOnLabel: "30 days from activation",
      };
    }

    const expiryMs = Number(planObj.expiryDate);
    const activationMs = Number(planObj.activationDate || expiryMs - 30 * 86400000);
    const totalMs = Math.max(1, expiryMs - activationMs);
    const diffMs = Math.max(0, expiryMs - nowMs);

    const daysLeft = Math.floor(diffMs / (1000 * 60 * 60 * 24));
    const hoursLeft = Math.floor((diffMs / (1000 * 60 * 60)) % 24);
    const minutesLeft = Math.floor((diffMs / (1000 * 60)) % 60);
    const secondsLeft = Math.floor((diffMs / 1000) % 60);
    const totalDays = Math.max(1, Math.round(totalMs / (1000 * 60 * 60 * 24)));
    const percentLeft = Math.min(100, Math.max(0, (diffMs / totalMs) * 100));
    const expiresOnLabel = new Date(expiryMs).toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });

    return {
      daysLeft,
      hoursLeft,
      minutesLeft,
      secondsLeft,
      totalDays,
      percentLeft,
      expiresOnLabel,
    };
  };

  // Reset modal step/forms ONLY when the modal opens, never while processing or canceling
  useEffect(() => {
    if (!isOpen) {
      document.body.style.overflow = "auto";
      return;
    }

    document.body.style.overflow = "hidden";
    const timer = setTimeout(() => {
      setStep("plans");
      setSelectedPlan(null);
      setPaymentError("");
      setCancelError("");
      setConfirmCancel(false);
      setFormData({ cardHolder: "", cardNumber: "", expiry: "", cvv: "" });
      setFormErrors({});
      checkPlanStatus();
    }, 0);

    const onOutsideClick = (event) => {
      if (
        modalRef.current &&
        !modalRef.current.contains(event.target) &&
        !isBusyRef.current
      ) {
        onCloseRef.current?.();
      }
    };

    document.addEventListener("mousedown", onOutsideClick);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("mousedown", onOutsideClick);
    };
  }, [isOpen, checkPlanStatus]);

  if (!isOpen) return null;

  const plans = [
    {
      id: "free",
      name: t("free") || "Free",
      price: 0,
      iconType: "Star",
      features: [
        "10 Messages / Day",
        "GPT-OSS 20B Model",
        "No File Uploads",
        "Standard Speed",
      ],
      color: "gray",
    },
    {
      id: "pro",
      name: t("pro") || "Pro",
      price: 19,
      iconType: "Zap",
      features: [
        "100 Messages / Day",
        "GPT-OSS 20B & Llama 3.1 8B Models",
        "File Uploads Included",
        "Priority Speed",
      ],
      popular: true,
      color: "emerald",
    },
    {
      id: "enterprise",
      name: t("enterprise") || "Enterprise",
      price: 99,
      iconType: "Building",
      features: [
        "Unlimited Messages",
        "All AI Models Unlocked (7+ Models)",
        "File Uploads Included",
        "24/7 Dedicated Support",
      ],
      color: "blue",
    },
  ];

  const getIcon = (type) => {
    switch (type) {
      case "Star":
        return <Star className="plan-icon" />;
      case "Zap":
        return <Zap className="plan-icon" />;
      case "Building":
        return <Building className="plan-icon" />;
      default:
        return null;
    }
  };

  const handleSelectPlan = (plan) => {
    const isCurrentlyFree = !activePlan || activePlan.id === "free";
    if (activePlan?.id === plan.id || (isCurrentlyFree && plan.id === "free")) {
      return;
    }
    if (plan.id === "free") {
      setCancelError("");
      setConfirmCancel("free");
      return;
    }
    setConfirmCancel(false);
    setSelectedPlan(plan);
    setStep("payment");
  };

  const handleCancelPlan = async () => {
    try {
      setIsCanceling(true);
      setCancelError("");
      await cancelPlan();
      setConfirmCancel(false);
      setStep("canceled");
    } catch (err) {
      console.error("Cancel plan error:", err);
      setCancelError(err.message || "Failed to cancel plan. Please try again.");
    } finally {
      setIsCanceling(false);
    }
  };

  const validateForm = () => {
    const errors = {};
    if (!formData.cardHolder.trim()) errors.cardHolder = "Name is required";
    if (!/^\d{16}$/.test(formData.cardNumber.replace(/\s/g, "")))
      errors.cardNumber = "Invalid card number";
    if (!/^\d{2}\/\d{2}$/.test(formData.expiry))
      errors.expiry = "Use MM/YY format";
    if (!/^\d{3}$/.test(formData.cvv)) errors.cvv = "Need 3 digits";

    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    let formattedValue = value;

    if (name === "cardNumber") {
      formattedValue = value.replace(/\D/g, "").substring(0, 16);
      formattedValue = formattedValue.replace(/(.{4})/g, "$1 ").trim();
    } else if (name === "expiry") {
      formattedValue = value.replace(/\D/g, "").substring(0, 4);
      if (formattedValue.length > 2) {
        formattedValue =
          formattedValue.substring(0, 2) + "/" + formattedValue.substring(2);
      }
    } else if (name === "cvv") {
      formattedValue = value.replace(/\D/g, "").substring(0, 3);
    }

    setFormData({ ...formData, [name]: formattedValue });
  };

  const processPayment = async (e) => {
    e.preventDefault();
    if (!validateForm() || !selectedPlan) return;

    setIsProcessing(true);
    setPaymentError("");

    try {
      // 1. Simulate API call for the credit card payment
      await new Promise((resolve) => {
        setTimeout(() => {
          resolve();
        }, 2000);
      });

      // 2. Fetch the current logged-in user to get their JWT token
      const userStr = sessionStorage.getItem("user");
      const userObj = userStr ? JSON.parse(userStr) : null;

      if (!userObj || !userObj.token) {
        throw new Error("You must be logged in to upgrade.");
      }

      const activationDate = Date.now();
      const durationDays = 30; // Default 30 days
      const expiryDate = activationDate + durationDays * 24 * 60 * 60 * 1000;

      // 3. 👉 THE FIX: Tell the backend database about the upgrade!
      const response = await fetch(`${API_BASE_PATH}/auth/profile`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${userObj.token}`,
        },
        body: JSON.stringify({
          subscription: selectedPlan.id, // Sends 'pro' or 'enterprise'
          planActivatedAt: activationDate,
          planExpiry: expiryDate,
          // Do NOT change role during plan upgrade. Role (user/admin) is separate from subscription (free/pro/enterprise).
        }),
      });

      if (!response.ok) {
        throw new Error("Payment processed, but failed to sync with database.");
      }

      // 4. Update local storage with the fresh data from the backend
      const updatedUser = await response.json();
      updateUser(updatedUser); // Update context state immediately

      // 5. Update activePlan in context (this updates ALL components instantly)

      const sanitizedPlan = {
        id: selectedPlan.id,
        name: selectedPlan.name,
        price: selectedPlan.price,
        iconType: selectedPlan.iconType,
        activationDate,
        expiryDate,
        status: "active",
      };

      // Context's setActivePlan handles both state + localStorage
      setActivePlan(sanitizedPlan);
      setStep("success");
    } catch (err) {
      console.error("Payment error:", err);
      setPaymentError(
        err.message || "Payment declined. Please check your card details.",
      );
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="upgrade-overlay" aria-modal="true" role="dialog">
      <div
        className={`upgrade-modal glass ${step === "payment" ? "payment-mode" : ""}`}
        ref={modalRef}
      >
        <button
          className="close-upgrade-btn"
          onClick={onClose}
          aria-label="Close"
        >
          <X size={20} />
        </button>

        {step === "plans" && (
          <>
            <div className="upgrade-header fade-in">
              <div className="crown-badge">
                <Crown size={24} />
              </div>
              <h1>{t("upgradeTitle") || "Upgrade Your Plan"}</h1>
              <p>
                {t("upgradeSubtitle") ||
                  "Unlock the full power of AI with our premium features."}
              </p>

              {activePlan && activePlan.id !== "free" ? (() => {
                const cd = getPlanCountdown(activePlan);
                return (
                  <div className="plan-expiration-banner">
                    <div className="plan-exp-banner-top">
                      <div className="plan-exp-title">
                        <Clock size={16} />
                        <span>
                          <strong>{activePlan.name} Plan</strong> expires on{" "}
                          <strong>{cd.expiresOnLabel}</strong>
                        </span>
                      </div>
                      <div className="plan-exp-counter" aria-label="Plan expiration countdown">
                        <span className="exp-unit">
                          <strong>{cd.daysLeft}</strong>d
                        </span>
                        <span className="exp-unit">
                          <strong>{String(cd.hoursLeft).padStart(2, "0")}</strong>h
                        </span>
                        <span className="exp-unit">
                          <strong>{String(cd.minutesLeft).padStart(2, "0")}</strong>m
                        </span>
                        <span className="exp-unit">
                          <strong>{String(cd.secondsLeft).padStart(2, "0")}</strong>s
                        </span>
                      </div>
                    </div>
                    <div className="plan-exp-progress-track">
                      <div
                        className="plan-exp-progress-fill"
                        style={{ width: `${cd.percentLeft}%` }}
                      />
                    </div>
                  </div>
                );
              })() : (
                <div className="plan-free-banner">
                  <span>Current Plan: <strong>Free</strong> (No expiration)</span>
                </div>
              )}
            </div>

            <div className="pricing-grid">
              {plans.map((plan) => {
                // If activePlan is null, we are on the 'free' plan
                const isActive =
                  activePlan?.id === plan.id ||
                  (!activePlan && plan.id === "free");

                return (
                  <div
                    key={plan.id}
                    className={`pricing-card ${plan.popular ? "popular" : ""} ${plan.color} ${isActive ? "active" : ""}`}
                  >
                    {plan.popular && (
                      <div className="popular-badge">
                        {t("popular") || "Most Popular"}
                      </div>
                    )}
                    {isActive && (
                      <div className="active-badge">
                        <Check size={14} />
                        {t("active") || "Active"}
                      </div>
                    )}
                    <div className="plan-header">
                      {getIcon(plan.iconType)}
                      <h3>{plan.name}</h3>
                      <div className="plan-price">
                        <span className="price-value">${plan.price}</span>
                        <span className="price-period">
                          /{t("perMonth") || "month"}
                        </span>
                      </div>
                    </div>

                    <ul className="plan-features">
                      {plan.features.map((feature, fIndex) => (
                        <li key={fIndex}>
                          <Check size={16} className="feature-check" />
                          <span>{feature}</span>
                        </li>
                      ))}
                    </ul>

                    <div className="plan-footer">
                      {isActive && activePlan && plan.id !== "free" ? (() => {
                        const cd = getPlanCountdown(activePlan);
                        return (
                          <div className="plan-status-info">
                            <div className="plan-status-heading">
                              <span className="plan-status-label">
                                <Clock size={14} aria-hidden="true" />
                                Time left
                              </span>
                              <span className="plan-status-date">
                                <span>Expires</span>
                                <strong>{cd.expiresOnLabel}</strong>
                              </span>
                            </div>
                            <div
                              className="plan-status-countdown"
                              aria-label={`${cd.daysLeft} days, ${cd.hoursLeft} hours, ${cd.minutesLeft} minutes remaining`}
                            >
                              <span className="plan-status-unit">
                                <strong>{cd.daysLeft}</strong>
                                <span>days</span>
                              </span>
                              <span className="plan-status-unit">
                                <strong>{String(cd.hoursLeft).padStart(2, "0")}</strong>
                                <span>hrs</span>
                              </span>
                              <span className="plan-status-unit">
                                <strong>{String(cd.minutesLeft).padStart(2, "0")}</strong>
                                <span>min</span>
                              </span>
                            </div>
                            <div
                              className="plan-status-progress-track"
                              role="progressbar"
                              aria-label="Plan time remaining"
                              aria-valuemin={0}
                              aria-valuemax={100}
                              aria-valuenow={Math.round(cd.percentLeft)}
                            >
                              <div
                                className="plan-exp-progress-fill"
                                style={{ width: `${cd.percentLeft}%` }}
                              />
                            </div>
                          </div>
                        );
                      })() : null}

                      <button
                        className={`plan-btn ${isActive ? "active-btn" : ""}`}
                        onClick={() => handleSelectPlan(plan)}
                        disabled={isActive || isCanceling}
                      >
                        {isActive
                          ? t("currentPlan") || "Current Plan"
                          : plan.id === "free"
                            ? "Downgrade to Free"
                            : activePlan && activePlan.id !== "free"
                              ? `Switch to ${plan.name}`
                              : t("upgradeNow") || "Upgrade Now"}
                      </button>

                      {((isActive && activePlan && plan.id !== "free") ||
                        (plan.id === "free" && confirmCancel === "free")) && (
                        <div className="cancel-plan-section">
                          {confirmCancel === true ||
                          (plan.id === "free" && confirmCancel === "free") ||
                          (isActive && confirmCancel === plan.id) ? (
                            <div className="cancel-confirm-box">
                              <span className="cancel-confirm-text">
                                {plan.id === "free"
                                  ? `Downgrade from ${activePlan?.name || "current"} to Free now?`
                                  : `Cancel your ${plan.name} plan now?`}
                              </span>
                              <div className="cancel-confirm-actions">
                                <button
                                  type="button"
                                  className="cancel-confirm-btn"
                                  onClick={handleCancelPlan}
                                  disabled={isCanceling}
                                >
                                  {isCanceling ? "Canceling..." : "Yes, Cancel"}
                                </button>
                                <button
                                  type="button"
                                  className="cancel-keep-btn"
                                  onClick={() => {
                                    setConfirmCancel(false);
                                    setCancelError("");
                                  }}
                                  disabled={isCanceling}
                                >
                                  Keep Plan
                                </button>
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              className="cancel-plan-btn"
                              onClick={() => {
                                setCancelError("");
                                setConfirmCancel(plan.id);
                              }}
                            >
                              Cancel Plan
                            </button>
                          )}
                          {cancelError && (
                            <div className="cancel-error-text">
                              {cancelError}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {step === "payment" && (
          <div className="payment-container slide-in">
            <div className="payment-header">
              <button className="back-btn" onClick={() => setStep("plans")}>
                <X size={20} className="rotate-45" />
                <span>Back to Plans</span>
              </button>
              <h2>Secure Checkout</h2>
            </div>

            <div className="payment-layout">
              <div className="payment-summary">
                <div className="summary-card">
                  <h3>Order Summary</h3>
                  <div className="summary-row">
                    <span>Plan</span>
                    <span className="summary-plan-name">
                      {selectedPlan.name}
                    </span>
                  </div>
                  <div className="summary-row">
                    <span>Duration</span>
                    <span>30 Days</span>
                  </div>
                  <div className="summary-divider"></div>
                  <div className="summary-row total">
                    <span>Total Cost</span>
                    <span>${selectedPlan.price}.00</span>
                  </div>
                  <div className="trust-badges">
                    <ShieldCheck size={16} /> <span>SSL Secure Payment</span>
                  </div>
                </div>
              </div>

              <div className="payment-form-section">
                <form onSubmit={processPayment} className="payment-form">
                  <div className="input-group">
                    <label>Card Holder Name</label>
                    <div className="input-with-icon">
                      <User size={18} className="input-icon" />
                      <input
                        type="text"
                        name="cardHolder"
                        placeholder="John Doe"
                        value={formData.cardHolder}
                        onChange={handleInputChange}
                        required
                      />
                    </div>
                    {formErrors.cardHolder && (
                      <span className="error-text">
                        {formErrors.cardHolder}
                      </span>
                    )}
                  </div>

                  <div className="input-group">
                    <label>Card Number</label>
                    <div className="input-with-icon">
                      <CreditCard size={18} className="input-icon" />
                      <input
                        type="text"
                        name="cardNumber"
                        placeholder="0000 0000 0000 0000"
                        value={formData.cardNumber}
                        onChange={handleInputChange}
                        required
                      />
                    </div>
                    {formErrors.cardNumber && (
                      <span className="error-text">
                        {formErrors.cardNumber}
                      </span>
                    )}
                  </div>

                  <div className="input-row">
                    <div className="input-group">
                      <label>Expiry Date</label>
                      <div className="input-with-icon">
                        <Calendar size={18} className="input-icon" />
                        <input
                          type="text"
                          name="expiry"
                          placeholder="MM/YY"
                          value={formData.expiry}
                          onChange={handleInputChange}
                          required
                        />
                      </div>
                      {formErrors.expiry && (
                        <span className="error-text">{formErrors.expiry}</span>
                      )}
                    </div>
                    <div className="input-group">
                      <label>CVV</label>
                      <div className="input-with-icon">
                        <Star size={18} className="input-icon" />
                        <input
                          type="password"
                          name="cvv"
                          placeholder="•••"
                          value={formData.cvv}
                          onChange={handleInputChange}
                          required
                        />
                      </div>
                      {formErrors.cvv && (
                        <span className="error-text">{formErrors.cvv}</span>
                      )}
                    </div>
                  </div>

                  {paymentError && (
                    <div className="payment-error-banner">
                      <AlertCircle size={18} />
                      <span>{paymentError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    className={`pay-now-btn ${isProcessing ? "loading" : ""}`}
                    disabled={isProcessing}
                  >
                    {isProcessing ? (
                      <div className="spinner"></div>
                    ) : (
                      <>
                        <Lock size={18} />
                        <span>Pay ${selectedPlan.price}.00 Now</span>
                      </>
                    )}
                  </button>

                  <p className="secure-text">
                    <ShieldCheck size={14} />
                    Your payment details are encrypted and secure.
                  </p>
                </form>
              </div>
            </div>
          </div>
        )}

        {step === "canceled" && (
          <div className="success-container scale-in">
            <div className="success-icon-wrapper">
              <Check size={64} className="success-icon" />
            </div>
            <h2>Plan Canceled</h2>
            <p>
              Your subscription has been canceled and your account is now on the{" "}
              <strong>Free</strong> plan.
            </p>
            <button className="finish-btn" onClick={onClose}>
              Done <ArrowRight size={18} />
            </button>
          </div>
        )}

        {step === "success" && (
          <div className="success-container scale-in">
            <div className="success-icon-wrapper">
              <ShieldCheck size={64} className="success-icon" />
            </div>
            <h2>Upgrade Successful!</h2>
            <p>
              Your account has been upgraded to the{" "}
              <strong>{activePlan?.name}</strong> plan.
            </p>
            <div className="success-details">
              <div className="detail-item">
                <Clock size={18} />
                <span>Valid for 30 days</span>
              </div>
              <div className="detail-item">
                <Check size={18} />
                <span>All features unlocked</span>
              </div>
            </div>
            <button className="finish-btn" onClick={onClose}>
              Get Started <ArrowRight size={18} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default UpgradeModal;
