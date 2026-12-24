export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

export const PASSWORD_HINT =
  "Use 10 to 128 characters. Don't use your email address or a very common password.";

/** Built-in list of very common passwords (matched case-insensitively). */
export const COMMON_PASSWORDS: ReadonlySet<string> = new Set([
  "123456",
  "password",
  "12345678",
  "qwerty",
  "123456789",
  "12345",
  "1234",
  "111111",
  "1234567",
  "dragon",
  "123123",
  "baseball",
  "abc123",
  "football",
  "monkey",
  "letmein",
  "shadow",
  "master",
  "666666",
  "qwertyuiop",
  "123321",
  "mustang",
  "1234567890",
  "michael",
  "654321",
  "superman",
  "1qaz2wsx",
  "7777777",
  "121212",
  "000000",
  "qazwsx",
  "123qwe",
  "killer",
  "trustno1",
  "jordan",
  "jennifer",
  "zxcvbnm",
  "asdfgh",
  "hunter",
  "buster",
  "soccer",
  "harley",
  "batman",
  "andrew",
  "tigger",
  "sunshine",
  "iloveyou",
  "2000",
  "charlie",
  "robert",
  "thomas",
  "hockey",
  "ranger",
  "daniel",
  "starwars",
  "klaster",
  "112233",
  "george",
  "asshole",
  "computer",
  "michelle",
  "jessica",
  "pepper",
  "1111",
  "zxcvbn",
  "555555",
  "11111111",
  "131313",
  "freedom",
  "777777",
  "pass",
  "fuck",
  "maggie",
  "159753",
  "aaaaaa",
  "ginger",
  "princess",
  "joshua",
  "cheese",
  "amanda",
  "summer",
  "love",
  "ashley",
  "nicole",
  "chelsea",
  "biteme",
  "matthew",
  "access",
  "yankees",
  "987654321",
  "dallas",
  "austin",
  "thunder",
  "taylor",
  "matrix",
  "mobilemail",
  "mom",
  "monitor",
  "monitoring",
  "montana",
  "moon",
  "moscow",
  "welcome",
  "password1",
  "password123",
  "admin",
  "administrator",
  "root",
  "toor",
  "changeme",
  "letmein123",
  "welcome1",
  "qwerty123",
  "1password",
  "passw0rd",
  "iloveyou1",
  "abc12345",
  "abcd1234",
  "1234qwer",
  "q1w2e3r4",
  "zaq12wsx",
  "asdfghjkl",
  "poiuytrewq",
  "kolkata",
  "mumbai",
  "india",
  "lifevels",
]);

function emailLocalPart(email: string): string {
  const normalized = email.trim().toLowerCase();
  const at = normalized.indexOf("@");
  return at > 0 ? normalized.slice(0, at) : normalized;
}

/**
 * Returns a plain error message when a password doesn't satisfy policy, or
 * null when it is acceptable. NIST-style: length and blocklist only, no
 * composition rules.
 */
export function passwordPolicyError(password: string, email?: string | null): string | null {
  if (typeof password !== "string" || password.length < PASSWORD_MIN_LENGTH) {
    return `Use at least ${PASSWORD_MIN_LENGTH} characters.`;
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    return `Use at most ${PASSWORD_MAX_LENGTH} characters.`;
  }
  const lowered = password.toLowerCase();
  if (COMMON_PASSWORDS.has(lowered)) {
    return "That password is too common. Choose a less common one.";
  }
  if (email) {
    const normalizedEmail = email.trim().toLowerCase();
    if (normalizedEmail) {
      const local = emailLocalPart(normalizedEmail);
      if (lowered === normalizedEmail || (local && lowered === local)) {
        return "Don't use your email address as your password.";
      }
    }
  }
  return null;
}
