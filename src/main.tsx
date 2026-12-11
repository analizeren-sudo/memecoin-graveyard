import React, { useMemo } from "react";
import ReactDOM from "react-dom/client";
import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import "@solana/wallet-adapter-react-ui/styles.css";
import "./styles.css";
import App from "./App";

// If anything ever throws while rendering, show a friendly card instead of a blank page.
class Boundary extends React.Component<{ children: React.ReactNode }, { err: Error | null }> {
  state = { err: null as Error | null };
  static getDerivedStateFromError(err: Error) { return { err }; }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24, fontFamily: "Space Grotesk, sans-serif" }}>
        <div style={{ maxWidth: 480, background: "#ff4545", color: "#fff", border: "2px solid #0b0b0b", borderRadius: 10, boxShadow: "5px 5px 0 #0b0b0b", padding: 24, textAlign: "center" }}>
          <div style={{ fontSize: 48 }}>🫠</div>
          <h2 style={{ fontFamily: "Lilita One, sans-serif", fontSize: 32, margin: "8px 0" }}>The shovel broke</h2>
          <p>Something went wrong while drawing this page.</p>
          <a href="/" style={{ display: "inline-block", marginTop: 12, background: "#fff", color: "#0b0b0b", border: "2px solid #0b0b0b", borderRadius: 10, padding: "8px 16px", fontWeight: 700 }}>Back to the graveyard</a>
        </div>
      </div>
    );
  }
}

function Root() {
  // All RPC traffic goes through our own /api/rpc proxy.
  const endpoint = useMemo(() => `${window.location.origin}/api/rpc`, []);
  return (
    <ConnectionProvider endpoint={endpoint}>
      {/* Wallet Standard auto-detects Phantom, Solflare, Backpack… */}
      <WalletProvider wallets={[]} autoConnect>
        <WalletModalProvider>
          <App />
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(<React.StrictMode><Boundary><Root /></Boundary></React.StrictMode>);
