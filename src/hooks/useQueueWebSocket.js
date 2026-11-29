import { useEffect, useRef } from "react";

export function useQueueWebSocket(onEventReceived) {
  const wsRef = useRef(null);

  useEffect(() => {
    const ws = new WebSocket("ws://localhost:8000/ws/queue");
    wsRef.current = ws;

    ws.onopen = () => {
      console.log("🟢 Connected to live OPD Queue WebSocket");
    };

    ws.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);
        if (onEventReceived) {
          onEventReceived(payload);
        }
      } catch (err) {
        console.error("WS Parse Error:", err);
      }
    };

    ws.onclose = () => {
      console.log("🔴 Disconnected from live OPD Queue WebSocket");
    };

    return () => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.close();
      }
    };
  }, [onEventReceived]);

  return wsRef.current;
}