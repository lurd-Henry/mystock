import express from "express";
import cors from "cors";
import helmet from "helmet";
import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import rateLimit from "express-rate-limit";
import crypto from "node:crypto";

import pool from "./config/db.js";

dotenv.config();

const app = express();

app.use(helmet());

app.use(cors({
    origin: process.env.CLIENT_URL || "https://mystock-gmpr.onrender.com",
    credentials: true
}));

// Shopify signs the original request bytes; preserve them for webhook verification.
app.use(express.json({ verify: (req, res, buffer) => { req.rawBody = Buffer.from(buffer); } }));


const PORT = process.env.PORT || 5000;
const roles = ["inventory_supervisor", "chef", "hostess"];

function issueToken(user) {
    return jwt.sign({ sub: user.id, role: user.role, name: user.full_name, teamId: user.team_id }, process.env.JWT_SECRET, { expiresIn: "12h" });
}

function authenticate(req, res, next) {
    const token = req.headers.authorization?.startsWith("Bearer ") ? req.headers.authorization.slice(7) : null;
    if (!token) return res.status(401).json({ message: "Please sign in." });
    try { req.user = jwt.verify(token, process.env.JWT_SECRET); next(); }
    catch { return res.status(401).json({ message: "Session expired. Please sign in again." }); }
}

function allow(...allowed) {
    return (req, res, next) => allowed.includes(req.user.role) ? next() : res.status(403).json({ message: "Your role does not allow this action." });
}

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false });

app.post("/api/auth/register-team", loginLimiter, async (req, res) => {
    const { teamName, fullName, email, password } = req.body || {};
    if (!teamName?.trim() || !fullName?.trim() || !email?.trim() || typeof password !== "string" || password.length < 10)
        return res.status(400).json({ message: "Provide a restaurant/team name, your name, email, and a password of at least 10 characters." });
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        const team = await client.query("INSERT INTO teams(name) VALUES($1) RETURNING id,name", [teamName.trim()]);
        const passwordHash = await bcrypt.hash(password, 12);
        const result = await client.query(`INSERT INTO users(full_name,email,password_hash,role,team_id)
          VALUES($1,lower($2),$3,'inventory_supervisor',$4) RETURNING id,full_name,email,role,team_id`, [fullName.trim(), email.trim(), passwordHash, team.rows[0].id]);
        await client.query("COMMIT");
        const user = { ...result.rows[0], team_name: team.rows[0].name };
        res.status(201).json({ token: issueToken(user), user });
    } catch (error) {
        await client.query("ROLLBACK");
        if (error.code === "23505") return res.status(409).json({ message: "An account with that email already exists. Sign in or use a different email." });
        console.error(error); res.status(500).json({ message: "Could not create your restaurant team." });
    } finally { client.release(); }
});

app.get("/api/auth/setup-status", async (req, res) => {
    try {
        const { rows } = await pool.query("SELECT EXISTS(SELECT 1 FROM users WHERE role = 'inventory_supervisor' AND is_active = TRUE) AS ready");
        res.json({ setupRequired: !rows[0].ready });
    } catch (error) { console.error(error); res.status(503).json({ message: "Could not check setup status." }); }
});

app.post("/api/auth/register", loginLimiter, async (req, res) => {
    const { fullName, email, password, bootstrapSecret } = req.body || {};
    if (!fullName?.trim() || !email?.trim() || typeof password !== "string" || password.length < 10 || !bootstrapSecret)
        return res.status(400).json({ message: "Provide your name, email, a password of at least 10 characters, and setup key." });
    const suppliedSecret = Buffer.from(String(bootstrapSecret));
    const configuredSecret = Buffer.from(process.env.BOOTSTRAP_SECRET || "");
    if (!configuredSecret.length || suppliedSecret.length !== configuredSecret.length || !crypto.timingSafeEqual(suppliedSecret, configuredSecret))
        return res.status(403).json({ message: "Invalid setup key." });
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        const exists = await client.query("SELECT 1 FROM users WHERE role = 'inventory_supervisor' AND is_active = TRUE LIMIT 1");
        if (exists.rowCount) { await client.query("ROLLBACK"); return res.status(403).json({ message: "Initial setup is already complete. Ask a supervisor to add your account." }); }
        const team = await client.query("INSERT INTO teams(name) VALUES($1) RETURNING id,name", [`${fullName.trim()}'s team`]);
        const hash = await bcrypt.hash(password, 12);
        const { rows } = await client.query("INSERT INTO users(full_name,email,password_hash,role,team_id) VALUES($1,lower($2),$3,'inventory_supervisor',$4) RETURNING id,full_name,email,role,team_id", [fullName.trim(), email.trim(), hash, team.rows[0].id]);
        await client.query("COMMIT");
        res.status(201).json({ token: issueToken(rows[0]), user: { ...rows[0], team_name: team.rows[0].name } });
    } catch (error) {
        await client.query("ROLLBACK");
        if (error.code === "23505") return res.status(409).json({ message: "An account with that email already exists." });
        console.error(error); res.status(500).json({ message: "Could not complete setup." });
    } finally { client.release(); }
});

app.post("/api/auth/login", loginLimiter, async (req, res) => {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const password = String(req.body?.password || "");
    try {
        const { rows } = await pool.query(`SELECT u.id,u.full_name,u.email,u.password_hash,u.role,u.is_active,u.team_id,t.name AS team_name
          FROM users u JOIN teams t ON t.id=u.team_id WHERE u.email=lower($1)`, [email]);
        const user = rows[0];
        if (!user || !user.is_active || !(await bcrypt.compare(password, user.password_hash))) return res.status(401).json({ message: "Email or password is incorrect." });
        res.json({ token: issueToken(user), user: { id: user.id, full_name: user.full_name, email: user.email, role: user.role, team_id: user.team_id, team_name: user.team_name } });
    } catch (error) { console.error(error); res.status(500).json({ message: "Could not sign in." }); }
});

app.get("/api/auth/me", authenticate, async (req, res) => {
    const { rows } = await pool.query("SELECT u.id,u.full_name,u.email,u.role,u.team_id,t.name AS team_name FROM users u JOIN teams t ON t.id=u.team_id WHERE u.id=$1 AND u.is_active=TRUE", [req.user.sub]);
    if (!rows[0]) return res.status(401).json({ message: "Account is inactive." });
    res.json({ user: rows[0] });
});

app.get("/api/inventory", authenticate, async (req, res) => {
    try {
        const { rows } = await pool.query(`SELECT id,item_name,description,category,unit,quantity,minimum_stock,shopify_variant_id,updated_at
          FROM inventory_items WHERE team_id=$1 ORDER BY lower(item_name)`, [req.user.teamId]);
        res.json({ items: rows });
    } catch (error) { console.error(error); res.status(500).json({ message: "Could not load inventory." }); }
});

app.post("/api/inventory", authenticate, allow("inventory_supervisor"), async (req, res) => {
    const { itemName, description = "", category = "", unit, quantity, minimumStock = 0, shopifyVariantId = "" } = req.body || {};
    const qty = Number(quantity), min = Number(minimumStock);
    if (!itemName?.trim() || !unit?.trim() || !Number.isFinite(qty) || qty < 0 || !Number.isFinite(min) || min < 0)
        return res.status(400).json({ message: "Enter an item name, unit, and valid non-negative quantities." });
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        const result = await client.query(`INSERT INTO inventory_items(team_id,item_name,description,category,unit,quantity,minimum_stock,shopify_variant_id,created_by)
          VALUES($1,$2,$3,$4,$5,$6,$7,NULLIF($8,''),$9) RETURNING *`, [req.user.teamId, itemName.trim(), description.trim(), category.trim(), unit.trim(), qty, min, String(shopifyVariantId).trim(), req.user.sub]);
        if (qty > 0) await client.query(`INSERT INTO inventory_transactions(item_id,performed_by,transaction_type,quantity,balance_before,balance_after,notes)
          VALUES($1,$2,'stock_received',$3,0,$3,'Opening stock')`, [result.rows[0].id, req.user.sub, qty]);
        await client.query("COMMIT"); res.status(201).json({ item: result.rows[0] });
    } catch (error) { await client.query("ROLLBACK"); if (error.code === "23505") return res.status(409).json({ message: "That Shopify variant is already linked." }); console.error(error); res.status(500).json({ message: "Could not add item." }); }
    finally { client.release(); }
});

app.post("/api/inventory/:id/receive", authenticate, allow("inventory_supervisor"), async (req, res) => {
    const amount = Number(req.body?.amount);
    if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ message: "Amount received must be greater than zero." });
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        const { rows } = await client.query("SELECT * FROM inventory_items WHERE id=$1 AND team_id=$2 FOR UPDATE", [req.params.id, req.user.teamId]);
        if (!rows[0]) { await client.query("ROLLBACK"); return res.status(404).json({ message: "Item not found." }); }
        const before = Number(rows[0].quantity), after = before + amount;
        await client.query("UPDATE inventory_items SET quantity=$2,updated_at=NOW() WHERE id=$1", [req.params.id, after]);
        await client.query("INSERT INTO inventory_transactions(item_id,performed_by,transaction_type,quantity,balance_before,balance_after) VALUES($1,$2,'stock_received',$3,$4,$5)", [req.params.id, req.user.sub, amount, before, after]);
        await client.query("COMMIT"); res.json({ quantity: after });
    } catch (error) { await client.query("ROLLBACK"); console.error(error); res.status(500).json({ message: "Could not receive stock." }); }
    finally { client.release(); }
});

app.post("/api/inventory/:id/withdraw", authenticate, allow("chef"), async (req, res) => {
    const amount = Number(req.body?.amount);
    if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ message: "Amount taken must be greater than zero." });
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        const { rows } = await client.query("SELECT * FROM inventory_items WHERE id=$1 AND team_id=$2 FOR UPDATE", [req.params.id, req.user.teamId]);
        if (!rows[0]) { await client.query("ROLLBACK"); return res.status(404).json({ message: "Item not found." }); }
        const before = Number(rows[0].quantity);
        if (amount > before) { await client.query("ROLLBACK"); return res.status(409).json({ message: "Amount taken cannot exceed available stock." }); }
        const after = before - amount;
        await client.query("UPDATE inventory_items SET quantity=$2,updated_at=NOW() WHERE id=$1", [req.params.id, after]);
        await client.query("INSERT INTO inventory_transactions(item_id,performed_by,transaction_type,quantity,balance_before,balance_after) VALUES($1,$2,'stock_withdrawn',$3,$4,$5)", [req.params.id, req.user.sub, amount, before, after]);
        await client.query("COMMIT"); res.json({ quantity: after });
    } catch (error) { await client.query("ROLLBACK"); console.error(error); res.status(500).json({ message: "Could not record usage." }); }
    finally { client.release(); }
});

app.post("/api/staff", authenticate, allow("inventory_supervisor"), async (req, res) => {
    const { fullName, email, password, role } = req.body || {};
    if (!fullName?.trim() || !email?.trim() || typeof password !== "string" || password.length < 10 || !roles.includes(role))
        return res.status(400).json({ message: "Provide a name, email, password (10+ characters), and valid staff role." });
    try {
        const hash = await bcrypt.hash(password, 12);
        const { rows } = await pool.query("INSERT INTO users(full_name,email,password_hash,role,team_id) VALUES($1,lower($2),$3,$4,$5) RETURNING id,full_name,email,role,team_id", [fullName.trim(), email.trim(), hash, role, req.user.teamId]);
        res.status(201).json({ user: rows[0] });
    } catch (error) { if (error.code === "23505") return res.status(409).json({ message: "That email is already registered." }); console.error(error); res.status(500).json({ message: "Could not create staff account." }); }
});

// Staff self-registration is invite-only. Raw invitation tokens are never stored in the database.
app.post("/api/staff/invitations", authenticate, allow("inventory_supervisor"), async (req, res) => {
    const role = req.body?.role;
    if (!roles.includes(role)) return res.status(400).json({ message: "Choose a valid staff role." });
    const token = crypto.randomBytes(32).toString("base64url");
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    try {
        await pool.query("INSERT INTO staff_registration_invites(token_hash,role,team_id,created_by,expires_at) VALUES($1,$2,$3,$4,NOW()+INTERVAL '7 days')", [tokenHash, role, req.user.teamId, req.user.sub]);
        res.status(201).json({ token, role, expiresInDays: 7 });
    } catch (error) { console.error(error); res.status(500).json({ message: "Could not create invitation." }); }
});

app.get("/api/staff/invitations/:token", loginLimiter, async (req, res) => {
    const hash = crypto.createHash("sha256").update(req.params.token).digest("hex");
    try {
        const { rows } = await pool.query("SELECT role,expires_at FROM staff_registration_invites WHERE token_hash=$1 AND used_at IS NULL AND expires_at>NOW()", [hash]);
        if (!rows[0]) return res.status(404).json({ message: "This invitation is invalid, expired, or already used." });
        res.json({ role: rows[0].role, expiresAt: rows[0].expires_at });
    } catch (error) { console.error(error); res.status(500).json({ message: "Could not check invitation." }); }
});

app.post("/api/auth/register-staff", loginLimiter, async (req, res) => {
    const { token, fullName, email, password } = req.body || {};
    if (!token || !fullName?.trim() || !email?.trim() || typeof password !== "string" || password.length < 10)
        return res.status(400).json({ message: "Provide your invitation, name, email, and a password of at least 10 characters." });
    const tokenHash = crypto.createHash("sha256").update(String(token)).digest("hex");
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        const invite = await client.query("SELECT id,role,team_id FROM staff_registration_invites WHERE token_hash=$1 AND used_at IS NULL AND expires_at>NOW() FOR UPDATE", [tokenHash]);
        if (!invite.rows[0]) { await client.query("ROLLBACK"); return res.status(400).json({ message: "This invitation is invalid, expired, or already used." }); }
        const hash = await bcrypt.hash(password, 12);
        const { rows } = await client.query("INSERT INTO users(full_name,email,password_hash,role,team_id) VALUES($1,lower($2),$3,$4,$5) RETURNING id,full_name,email,role,team_id", [fullName.trim(), email.trim(), hash, invite.rows[0].role, invite.rows[0].team_id]);
        await client.query("UPDATE staff_registration_invites SET used_at=NOW() WHERE id=$1", [invite.rows[0].id]);
        await client.query("COMMIT");
        res.status(201).json({ token: issueToken(rows[0]), user: rows[0] });
    } catch (error) {
        await client.query("ROLLBACK");
        if (error.code === "23505") return res.status(409).json({ message: "An account with that email already exists." });
        console.error(error); res.status(500).json({ message: "Could not create your account." });
    } finally { client.release(); }
});

// Shopify Admin webhook: orders/paid. Match line item variant_id to inventory_items.shopify_variant_id.
app.post("/api/webhooks/shopify/orders-paid", async (req, res) => {
    const secret = process.env.SHOPIFY_WEBHOOK_SECRET;
    const signature = req.get("X-Shopify-Hmac-Sha256") || "";
    if (!secret || !req.rawBody) return res.status(503).send("Webhook is not configured");
    const expected = crypto.createHmac("sha256", secret).update(req.rawBody).digest("base64");
    const a = Buffer.from(signature), b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return res.status(401).send("Invalid signature");
    const order = req.body, orderId = String(order?.id || "");
    if (!orderId) return res.status(400).send("Missing order id");
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        const claimed = await client.query("INSERT INTO shopify_processed_orders(order_id) VALUES($1) ON CONFLICT DO NOTHING RETURNING order_id", [orderId]);
        if (!claimed.rowCount) { await client.query("COMMIT"); return res.status(200).send("Already processed"); }
        for (const line of order.line_items || []) {
            if (!line.variant_id || !Number(line.quantity)) continue;
            const found = await client.query("SELECT id,team_id,quantity,unit FROM inventory_items WHERE shopify_variant_id=$1 FOR UPDATE", [String(line.variant_id)]);
            if (!found.rows[0]) continue;
            const item = found.rows[0], used = Number(line.quantity), before = Number(item.quantity);
            if (used > before) throw new Error(`Insufficient stock for linked variant ${line.variant_id}`);
            const after = before - used;
            // Shopify quantity is measured in product units; use 1:1 deduction for the linked stock unit.
            await client.query("UPDATE inventory_items SET quantity=$2,updated_at=NOW() WHERE id=$1", [item.id, after]);
            const actor = await client.query("SELECT id FROM users WHERE team_id=$1 AND role='inventory_supervisor' AND is_active=TRUE ORDER BY created_at LIMIT 1", [item.team_id]);
            if (actor.rows[0]) await client.query(`INSERT INTO inventory_transactions(item_id,performed_by,transaction_type,quantity,balance_before,balance_after,notes,reference_id)
              VALUES($1,$2,'order_deduction',$3,$4,$5,'Shopify paid order',$6)`, [item.id, actor.rows[0].id, used, before, after, orderId]);
        }
        await client.query("COMMIT"); res.status(200).send("Order inventory updated");
    } catch (error) { await client.query("ROLLBACK"); console.error("Shopify order deduction failed:", error.message); res.status(500).send("Order deduction failed"); }
    finally { client.release(); }
});


// API HOMEPAGE
app.get("/", (req, res) => {
    res.json({
        success: true,
        application: "MyStock",
        developer: "Henry",
        status: "API is running"
    });
});


// DATABASE CONNECTION TEST
app.get("/api/health", async (req, res) => {

    try {

        const result = await pool.query(`
            SELECT NOW() AS database_time
        `);

        res.json({
            success: true,
            application: "MyStock",
            database: "Connected",
            database_time: result.rows[0].database_time
        });

    } catch (error) {

        console.error("Database connection failed:", error.message);

        res.status(503).json({
            success: false,
            database: "Disconnected",
            message: "Database connection failed"
        });

    }

});


// 404 HANDLER
app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: "API endpoint not found"
    });
});


app.listen(PORT, () => {
    console.log(`MyStock API running on port ${PORT}`);
});
