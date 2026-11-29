import React, { createContext, useContext, useState, useCallback } from "react";

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  // Remove toast by ID
  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Universal Toast Dispatcher supporting object & positional signatures
  const addToast = useCallback((payload, maybeTypeOrMessage = "info", maybeDurationOrType = 4000) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    let toastObj = { id, title: null, message: "", type: "info", duration: 4000 };

    // Pattern 1: Object syntax -> addToast({ title, message, type, duration })
    if (typeof payload === "object" && payload !== null) {
      toastObj = {
        ...toastObj,
        ...payload,
        id,
        type: payload.type || "info",
        duration: payload.duration || 4000
      };
    } 
    // Pattern 2: 3-argument positional -> showToast(title, message, type)
    else if (
      typeof payload === "string" && 
      typeof maybeTypeOrMessage === "string" && 
      typeof maybeDurationOrType === "string"
    ) {
      toastObj = {
        ...toastObj,
        title: payload,
        message: maybeTypeOrMessage,
        type: maybeDurationOrType.toLowerCase(),
        duration: 4000
      };
    }
    // Pattern 3: 2-argument positional -> showToast(message, type, duration)
    else if (typeof payload === "string") {
      toastObj = {
        ...toastObj,
        message: payload,
        type: typeof maybeTypeOrMessage === "string" ? maybeTypeOrMessage.toLowerCase() : "info",
        duration: typeof maybeDurationOrType === "number" ? maybeDurationOrType : 4000
      };
    }

    // Append to active stack
    setToasts((prev) => [...prev, toastObj]);

    // Schedule auto-dismissal
    if (toastObj.duration > 0) {
      setTimeout(() => {
        removeToast(id);
      }, toastObj.duration);
    }

    return id;
  }, [removeToast]);

  // showToast is an exact alias of addToast
  const showToast = addToast;

  // Direct convenience shortcuts
  const success = useCallback((msg, title = null) => addToast({ type: "success", message: msg, title }), [addToast]);
  const error = useCallback((msg, title = null) => addToast({ type: "error", message: msg, title }), [addToast]);
  const warning = useCallback((msg, title = null) => addToast({ type: "warning", message: msg, title }), [addToast]);
  const info = useCallback((msg, title = null) => addToast({ type: "info", message: msg, title }), [addToast]);

  return (
    <ToastContext.Provider value={{ 
      toasts, 
      addToast, 
      showToast, 
      removeToast, 
      success, 
      error, 
      warning, 
      info 
    }}>
      {children}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return context;
}