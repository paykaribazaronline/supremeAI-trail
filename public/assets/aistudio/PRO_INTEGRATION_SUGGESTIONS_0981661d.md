# SupremeAI Control Tower Topology UI — Pro Integration Guide

> উৎস: `create-interactive-admin-graphs.zip` থেকে বাছাইকৃত UI ফাইলসমূহ এবং `supremeai-public` + `supremeai` আর্কিটেকচারের সাথে সমন্বিত ইন্টিগ্রেশন পরামর্শ।

---

## ১. এই ফোল্ডারে যা নেওয়া হয়েছে (Reusable UI & Types)

| ফাইল | কাজ | আমাদের কোথায় ব্যবহার হবে |
| :--- | :--- | :--- |
| `GraphCanvas.tsx` | ২৫-নোড / ৪৬-এজ ইন্টারেক্টিভ SVG/Canvas টপোলজি গ্রাফ (Zoom, Pan, Fit Graph, Live Health Rings) | `src/components/admin/AdminArchitectureTopologyView.tsx` |
| `NodeInspector.tsx` | নোড, এজ ও ইনসিডেন্ট ইনস্পেক্টর ড্রয়ার (`ack` / `check` অ্যাকশনসহ) | `src/components/admin/AdminEntityInspectorDrawer.tsx` |
| `ui.tsx` | টপোলজি কার্ড, ব্যাজ ও স্ট্যাটাস প্রিমিটিভস | `src/components/admin/AdminDataVizPrimitives.tsx` |
| `AdminConsole.tsx` | ৫-ট্যাব Control Tower লেআউট (`Service graph`, `Incidents`, `MCP capabilities`, `Audit trail`, `Federation`) | `src/components/admin/AdminMissionControlView.tsx` / `AdminGroupHubView.tsx` |
| `graph-types.ts` | নোড, এজ ও স্ন্যাপশট টাইপস্ক্রিপ্ট ইন্টারফেস | `src/types/controlCenter.ts` |

---

## ২. যা বাদ দেওয়া হয়েছে (কেন নেবেন না)

- `src/app/api/*` (Next.js App Router API) এবং `src/db/*` (Drizzle ORM): আমাদের প্রজেক্ট **React 19 + Vite + Cloudflare Pages / Private Edge Gateway** আর্কিটেকচারে চলে। তাই Drizzle/Next.js ব্যাকএন্ড নেওয়ার দরকার নেই—আমাদের বিদ্যমান `infrastructure/edge-gateway/` (`supremeai`) এবং `mcpTower` / `adminRealData` API-ই ব্যবহার করুন।

---

## ৩. Pro Integration পরামর্শ (Zero Regression)

1. **Next.js-নির্দিষ্ট ইমপোর্ট সরান:** `GraphCanvas.tsx` বা `AdminConsole.tsx`-এ `'use client'` বা `next/*` ইমপোর্ট থাকলে সেগুলো সরিয়ে সাধারণ React 19 কম্পোনেন্ট হিসেবে নিন।
2. **লাইভ ডেটা ওয়্যারিং:** `AdminConsole.tsx`-এর স্ট্যাটিক/ড্রিজল `fetch('/api/graph')` কলগুলোকে আমাদের বিদ্যমান `adminService.ts` / `coreAdminBridge.ts` (`/api/admin/mcp-tower`, `/api/admin/health`) এন্ডপয়েন্টে পয়েন্ট করুন।
3. **৫-ট্যাব Control Tower রি-অর্গানাইজেশন:**
   - **Service graph:** লাইভ মেস টপোলজি (`GraphCanvas`)
   - **Incidents:** লাইভ অ্যালার্ট ও অডিট ফাইন্ডিং (`AdminAlertsView`)
   - **MCP capabilities:** MCP Tower টুলস ও মডেল রেজিস্ট্রি (`McpModelRegistryPanel`)
   - **Audit trail:** অ্যাডমিন অ্যাকশন লগ (`AdminLogsView`)
   - **Federation:** প্রোভাইডার কী পুল ও ক্রস-রিপো সিঙ্ক (`AdminProviderKeysView`)
4. **TypeScript & Test গেট:** ইন্টিগ্রেট করার পর `npx tsc --noEmit` এবং `vitest` রান করে জিরো-রিগ্রেশন নিশ্চিত করুন।

---

## ৪. পূর্ণাঙ্গ Admin Control Panel অডিট ও ৫-ফেজ আপডেট (সমন্বিত)

- **ক্যানোনিকাল API নেমস্পেস:** `/admin-api/*` নয় — সর্বদা বিদ্যমান **`/api/admin/*`** এবং **`/api/admin/control-plane/*`** ব্যবহার করুন।
- **আসল প্রোডাকশন টপোলজি:** পুরনো `RENDER_7_SERVICES`-এর বদলে **Cloudflare (`supremeai-studio` Proxy → `EDGE_GATEWAY` → `supremeai-core-edge`) + Supabase (১৭০ টেবিল) + GitHub Actions + Infisical + MCP Tower** দেখান।
- **৫-ফেজ বাস্তবায়ন ক্রম:**
  1. **Phase 1:** `ControlCenterSafetyGateModal.tsx`-এর নকল `Math.random()` টোকেন সরিয়ে সার্ভার-ভেরিফায়েড **TOTP / WebAuthn Passkey (`X-Admin-StepUp-Token`)** + আসল Cloudflare/Supabase/MCP Tower টপোলজি।
  2. **Phase 2:** Customers (`suspend/unban`, `credit_wallets`, `tenant_limits`) ও Security (`block-ip` / Edge firewall)-এর `501 notWired` ফিক্স।
  3. **Phase 3:** Live LLM Gateway (`provider_configs`), Infisical Key Rotation (`secret_rotations`), এবং ১৭০-টেবিল Supabase Schema & RLS Inspector।
  4. **Phase 4:** Live HITL (`hitl_approvals`), Task Queue/Cron (`scheduled_tasks`, `operational_tasks`), Agent Swarm (`agent_leases`) ও Memory Governance (`ai_memory`)।
  5. **Phase 5:** Cloudflare Cache Purge / Pages Rollback / `ops-maintenance.yml` dispatch + `Cmd/Ctrl+K` কমান্ড প্যালেট শর্টকাট।

---

## ৫. `develop-interactive-admin-dashboard-graphs.zip` থেকে নেওয়া অতিরিক্ত আইডিয়া

- **`NodeDrawer_v2.tsx` (`NodeDrawer.tsx`):** নোড ক্লিক করলে শুধু তথ্য নয়, সরাসরি **এক-ক্লিক অ্যাকশন** (`actions.ts` প্যাটার্ন — যেমন Re-probe, Acknowledge, Restart/Sync) চালানোর ড্রয়ার ডিজাইন।
- **`ADMIN_GRAPH.md`:** টপোলজি গ্রাফের স্পেসিফিকেশন ও অ্যাকশন ফ্লো ডকুমেন্টেশন (যা আমাদের `/api/admin/*` + `X-Admin-StepUp-Token` গেটের সাথে সরাসরি ওয়্যার করা যাবে)।

---

## ৬. `develop-interactive-admin-dashboard-graphs_(1).zip` থেকে নেওয়া Constellation UI

- **`WholeProjectConstellationView.tsx`:** পুরো প্রজেক্টের আর্কিটেকচার এক নজরে দেখার Constellation ভিউ।
- **`InteractiveGraphCanvas.tsx` & `NodeActionInspectorDrawer.tsx`:** নোড-ইনস্পেক্টর ও অ্যাকশন ড্রয়ারের আপডেটেড সংস্করণ।
- **`SupremeAdminGraphDashboard.tsx` & `graphTypes.ts`:** ড্যাশবোর্ড কন্টেইনার ও টাইপ।
- **`mcpTowerLive.ts`:** `supremeai-mcp-tower-live.onrender.com` লাইভ ক্লায়েন্ট রেফারেন্স।
