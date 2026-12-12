import User from "../models/User.js";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

// Helper to generate JWT Token
const generateToken = (id) => {
    if (!process.env.JWT_SECRET) {
        throw new Error("JWT_SECRET is not configured");
    }

    return jwt.sign({ id }, process.env.JWT_SECRET, {
        expiresIn: "7d"
    });
};

// --------------------
// Register User
// --------------------
export const registerUser = async (req, res) => {
    try {
        const {
            fullName,
            email,
            password,
            age,
            height,
            weight,
            lastPeriodDate,
            averageCycleLength,
            bloodGroup,
            hasPCOS,
            hasThyroid,
            medicalHistory,
            emergencyContact,
            consent
        } = req.body;

        const normalizedEmail =
            typeof email === "string" ? email.trim().toLowerCase() : "";

        if (
            typeof fullName !== "string" ||
            !fullName.trim() ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)
        ) {
            return res.status(400).json({
                message: "Please provide a valid name and email address"
            });
        }

        if (typeof password !== "string" || password.length < 8) {
            return res.status(400).json({
                message: "Password must be at least 8 characters long"
            });
        }

        // Check existing user
        const existingUser = await User.findOne({
            email: normalizedEmail
        });

        if (existingUser) {
            return res.status(400).json({
                message: "User already exists"
            });
        }

        // Hash password
        const hashedPassword = await bcrypt.hash(password, 10);

        // Save user
        const user = await User.create({
            fullName,
            email: normalizedEmail,
            password: hashedPassword,
            age,
            height,
            weight,
            bloodGroup,
            lastPeriodDate,
            averageCycleLength,
            hasPCOS,
            hasThyroid,
            medicalHistory,
            emergencyContact,
            consent
        });

        // Format user object without password
        const userResponse = user.toObject();
        delete userResponse.password;

        return res.status(201).json({
            message: "Registration Successful",
            user: userResponse
        });

    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({
                message: "Email already registered. Please login."
            });
        }

        console.error("Registration Error:", error);

        return res.status(500).json({
            message: "Registration failed. Please try again."
        });
    }
};

// Reports only whether the application already has an account.
// It does not expose account, email, or identity information.
export const getRegistrationStatus = async (req, res) => {
    try {
        const registered = await User.exists({});

        return res.status(200).json({
            registered: Boolean(registered)
        });
    } catch (error) {
        console.error("Registration Status Error:", error);

        return res.status(500).json({
            message: "Failed to check registration status"
        });
    }
};

// --------------------
// Login User
// --------------------
export const loginUser = async (req, res) => {
    try {
        const { email, password } = req.body;

        if (
            typeof email !== "string" ||
            typeof password !== "string" ||
            !email.trim() ||
            !password
        ) {
            return res.status(400).json({
                message: "Please provide email and password"
            });
        }

        const normalizedEmail = email.trim().toLowerCase();

        const user = await User.findOne({
            email: normalizedEmail
        }).select("+password");

        if (!user) {
            return res.status(401).json({
                message: "Invalid email or password"
            });
        }

        const match = await bcrypt.compare(password, user.password);

        if (!match) {
            return res.status(401).json({
                message: "Invalid email or password"
            });
        }

        const token = generateToken(user._id);

        const userResponse = user.toObject();
        delete userResponse.password;

        return res.status(200).json({
            message: "Login Successful",
            token,
            user: userResponse
        });

    } catch (error) {
        console.error("Login Error:", error);

        return res.status(500).json({
            message: "Login failed. Please try again."
        });
    }
};

// --------------------
// Get Current User
// --------------------
export const getMe = async (req, res) => {
    try {
        const userId = req.user._id;

        const user = await User.findById(userId).select("-password");

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        return res.status(200).json({
            success: true,
            user
        });

    } catch (error) {
        console.error("Get Profile Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch user profile"
        });
    }
};

// --------------------
// Update User Profile
// --------------------
export const updateProfile = async (req, res) => {
    try {
        const { age, height, weight, fullName } = req.body;

        // Validate required fields
        if (age === undefined || height === undefined || weight === undefined) {
            return res.status(400).json({
                success: false,
                message: "Age, height and weight are required"
            });
        }

        const parsedAge = Number(age);
        const parsedHeight = Number(height);
        const parsedWeight = Number(weight);

        // Validate numeric values
        if (
            !Number.isFinite(parsedAge) ||
            !Number.isFinite(parsedHeight) ||
            !Number.isFinite(parsedWeight)
        ) {
            return res.status(400).json({
                success: false,
                message: "Age, height and weight must be valid numbers"
            });
        }

        // Validate reasonable ranges
        if (parsedAge < 10 || parsedAge > 60) {
            return res.status(400).json({
                success: false,
                message: "Age must be between 10 and 60 years"
            });
        }

        if (parsedHeight < 100 || parsedHeight > 250) {
            return res.status(400).json({
                success: false,
                message: "Height must be between 100 and 250 cm"
            });
        }

        if (parsedWeight < 20 || parsedWeight > 300) {
            return res.status(400).json({
                success: false,
                message: "Weight must be between 20 and 300 kg"
            });
        }

        if (
            fullName !== undefined &&
            (typeof fullName !== "string" ||
                fullName.trim().length < 1 ||
                fullName.trim().length > 100)
        ) {
            return res.status(400).json({
                success: false,
                message: "Name must be 1 to 100 characters"
            });
        }

        // Find logged-in user
        const user = await User.findById(req.user._id);

        if (!user) {
            return res.status(404).json({
                success: false,
                message: "User not found"
            });
        }

        // Update only permitted fields
        if (typeof fullName === "string") {
            user.fullName = fullName.trim();
        }

        user.age = parsedAge;
        user.height = parsedHeight;
        user.weight = parsedWeight;

        await user.save();

        // Remove password from response
        const userResponse = user.toObject();
        delete userResponse.password;

        return res.status(200).json({
            success: true,
            message: "Profile updated successfully",
            user: userResponse
        });

    } catch (error) {
        console.error("Update Profile Error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to update profile"
        });
    }
};