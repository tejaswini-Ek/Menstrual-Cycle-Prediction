import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
{
    fullName: {
        type: String,
        required: true,
        trim: true
    },

    email: {
        type: String,
        required: true,
        unique: true,
        lowercase: true,
        trim: true
    },

    password: {
        type: String,
        required: true,
        select: false
    },

    age: {
        type: Number
    },

    height: {
        type: Number
    },

    weight: {
        type: Number
    },

    bloodGroup: String,

    lastPeriodDate: {
        type: Date
    },

    averageCycleLength: {
        type: Number,
        default: 28
    },

    hasPCOS: {
        type: Boolean,
        default: false
    },

    hasThyroid: {
        type: Boolean,
        default: false
    },

    medicalHistory: String,

    emergencyContact: {
        name: String,
        relation: String,
        phone: String
    },

    // Recorded on the server when the account is created.
    consent: {
        healthData: Boolean,
        predictions: Boolean,
        acceptedAt: Date,
        version: String
    },

    settings: {
        language: {
            type: String,
            default: "English"
        },

        darkMode: {
            type: Boolean,
            default: false
        },

        notifications: {
            type: Boolean,
            default: true
        }
    }

},
{
    timestamps: true
});

export default mongoose.model("User", userSchema);