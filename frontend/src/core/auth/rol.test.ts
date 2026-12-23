import { describe, expect, it } from "vitest";
import { puedeGestionarCuenta } from "./rol";

const admin = { roles: ["ADMIN"] };
const mod = { roles: ["MOD"] };

describe("puedeGestionarCuenta", () => {
	it("solo un ADMIN gestiona la cuenta de otro ADMIN", () => {
		expect(puedeGestionarCuenta(admin, admin)).toBe(true);
		expect(puedeGestionarCuenta(mod, admin)).toBe(false);
		expect(puedeGestionarCuenta(null, admin)).toBe(false);
		expect(puedeGestionarCuenta(mod, mod)).toBe(true);
	});
});
