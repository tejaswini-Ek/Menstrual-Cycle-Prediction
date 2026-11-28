import mongoose from "mongoose";

const dailyLogSchema = new mongoose.Schema(
{
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true
    },

    date: {
        type: Date,
        default: Date.now
    },

    mentalHealth: {
        mood: {
            type: Number,
            min: 1,
            max: 10,
            required: true
        },
        stressLevel: {
            type: Number,
            min: 1,
            max: 10,
            required: true
        }
    },

    physicalHealth: {
        bleeding: {
            type: Boolean,
            default: false
        },
        flow: {
            type: String,
            enum: ["None", "Light", "Medium", "Heavy"],
            default: "None"
        },
        painLevel: {
            type: Number,
            min: 0,
            max: 10,
            default: 0
        },
        // 7 Key Symptoms extracted from dataset:
        // ["Cramps", "Bloating", "Headache", "Fatigue", "Mood Swings", "Acne", "Backache"]
        symptoms: [
            {
                type: String,
                enum: ["Cramps", "Bloating", "Headache", "Fatigue", "Mood Swings", "Acne", "Backache"]
            }
        ]
    },

    lifestyle: {
        sleepHours: Number,
        waterIntake: Number,
        exerciseMinutes: Number
    },

    vitals: {
        weight: Number,
        bodyTemperature: Number
    },

    notes: {
        type: String
    }
},
{
    timestamps: true
});

dailyLogSchema.index(
    { user: 1, date: 1 },
    { unique: true }
);

export default mongoose.model("DailyLog", dailyLogSchema);