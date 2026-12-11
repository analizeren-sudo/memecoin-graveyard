import { json } from "../../_lib/cg";
import { clearCookie, noStore } from "../../_lib/admin";

export const onRequestPost: PagesFunction = async () => json({ ok: true }, 200, { ...noStore, "set-cookie": clearCookie() });
