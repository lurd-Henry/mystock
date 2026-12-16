import express from "express";
import cors from "cors";
import helmet from "helmet";
import dotenv from "dotenv";

import pool from "./config/db.js";

dotenv.config();

const app = express();

app.use(helmet());

app.use(cors({
    origin: process.env.CLIENT_URL || "http://localhost:5173",
    credentials: true
}));

app.use(express.json());


const PORT = process.env.PORT || 5000;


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
