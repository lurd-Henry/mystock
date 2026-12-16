import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import helmet from "helmet";

dotenv.config();

const app = express();

app.use(helmet());

app.use(cors({
    origin: process.env.CLIENT_URL || "http://localhost:5173",
    credentials: true
}));

app.use(express.json());

const PORT = process.env.PORT || 5000;

// API Homepage
app.get("/", (req, res) => {
    res.json({
        success: true,
        message: "Welcome to MyStock API",
        developer: "Henry",
        status: "Running"
    });
});

// Health check
app.get("/api/health", (req, res) => {
    res.json({
        success: true,
        message: "MyStock server is healthy"
    });
});

app.listen(PORT, () => {
    console.log(`MyStock API running on port ${PORT}`);
});
