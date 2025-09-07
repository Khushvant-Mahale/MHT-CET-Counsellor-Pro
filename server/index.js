// server/index.js
import express from "express";
import cors from "cors";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import dotenv from "dotenv";

dotenv.config();

const app = express();
app.use(cors({ origin: true, credentials: true }));
app.use(express.json());

const JWT_SECRET = process.env.JWT_SECRET || "dev-secret-change-me";

// In-memory users for demo; replace with DB (SQLite/Postgres).
// Passwords are bcrypt hashed (use bcrypt.hashSync("password", 10))
let users = [
  {
    id: 1,
    username: "admin",
    passwordHash: bcrypt.hashSync("password123", 10),
    role: "admin",
  },
  {
    id: 2,
    username: "Chaitanya-Bhandari",
    passwordHash: bcrypt.hashSync("Pass@1234", 10),
    role: "counsellor",
  },
];

function signToken(user) {
  return jwt.sign(
    { sub: user.id, username: user.username, role: user.role },
    JWT_SECRET,
    {
      expiresIn: "7d",
    }
  );
}

function authMiddleware(req, res, next) {
  const h = req.headers.authorization || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : null;
  if (!token) return res.status(401).json({ error: "Missing token" });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ error: "Invalid token" });
  }
}

// Sign up (optional; remove if you don’t want open signup)
app.post("/auth/signup", async (req, res) => {
  const { username, password, role = "counsellor" } = req.body || {};
  if (!username || !password)
    return res.status(400).json({ error: "username & password required" });
  if (users.find((u) => u.username === username))
    return res.status(409).json({ error: "User exists" });
  const passwordHash = await bcrypt.hash(password, 10);
  const user = { id: Date.now(), username, passwordHash, role };
  users.push(user);
  return res.json({ ok: true });
});

// Login
app.post("/auth/login", async (req, res) => {
  const { username, password } = req.body || {};
  const user = users.find((u) => u.username === username);
  if (!user) return res.status(401).json({ error: "Invalid credentials" });
  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) return res.status(401).json({ error: "Invalid credentials" });
  const token = signToken(user);
  res.json({
    token,
    user: { id: user.id, username: user.username, role: user.role },
  });
});

// Me (validate token / restore session)
app.get("/auth/me", authMiddleware, (req, res) => {
  const u = users.find((u) => u.id === req.user.sub);
  if (!u) return res.status(404).json({ error: "User not found" });
  res.json({ user: { id: u.id, username: u.username, role: u.role } });
});

// Example protected resource
app.get("/protected/stats", authMiddleware, (req, res) => {
  res.json({ message: `Hello ${req.user.username}`, role: req.user.role });
});

const port = process.env.PORT || 5174;
app.listen(port, () =>
  console.log(`Auth API running on http://localhost:${port}`)
);
