// Rule-based wellness suggestions. Every suggestion carries a "because"
// line that points to the user's own data, so nothing is a black box.
// These are general self-care suggestions, not medical advice or diagnosis.

export const MIN_LOGS_FOR_LIFESTYLE_TIPS = 3;

export const getAgeGroup = (age) => {
    if (!Number.isFinite(age)) return null;
    if (age < 18) return "Under 18";
    if (age <= 24) return "18-24";
    if (age <= 34) return "25-34";
    if (age <= 45) return "35-45";
    return "Above 45";
};

// General education text per age group. Wording is deliberately cautious.
// Review and cite your own sources for the report before relying on it.
export const AGE_GUIDANCE = {
    "Under 18": {
        title: "Under 18",
        text:
            "Cycles are often still settling in the first few years after " +
            "periods begin, so more variation than later in life can be " +
            "common. Keeping a record helps you and a doctor see your own " +
            "pattern. If periods are very painful, very heavy, or stop for " +
            "a long time, talk to a doctor, school nurse or a trusted adult."
    },
    "18-24": {
        title: "18-24",
        text:
            "A steady record of period start dates and symptoms gives the " +
            "most useful picture of your own pattern. Sleep, stress and " +
            "big changes in routine can all shift a cycle by a few days."
    },
    "25-34": {
        title: "25-34",
        text:
            "Your own cycle history is the best guide to what is usual " +
            "for you. Note changes that last for several cycles, and " +
            "mention them to a doctor if you are concerned."
    },
    "35-45": {
        title: "35-45",
        text:
            "Cycle length and symptoms can begin to change in the later " +
            "reproductive years. Keep logging so that changes are easy to " +
            "see, and talk to a doctor about anything that worries you, " +
            "such as much heavier bleeding or periods that stop."
    },
    "Above 45": {
        title: "Above 45",
        text:
            "Many people notice changes in their cycle around this time, " +
            "and cycles can become less predictable. Estimates in this app " +
            "are less certain here. Please talk to a doctor about heavy " +
            "bleeding, bleeding between periods, or any change that " +
            "worries you."
    }
};

export const UNKNOWN_AGE_GUIDANCE = {
    title: "Add your age",
    text:
        "Add your age in Profile settings to see guidance written for " +
        "your age group."
};

const PHASE_TIPS = {
    Menstrual: {
        title: "Go gently during your period",
        text:
            "Rest when you need to, drink water, and choose light " +
            "movement such as walking if it feels comfortable."
    },
    Follicular: {
        title: "A good time to build routines",
        text:
            "Many people feel more energetic in this part of the cycle. " +
            "If that is true for you, it can suit regular activity."
    },
    Ovulation: {
        title: "Notice how you feel",
        text:
            "Some people notice changes in energy or discharge around " +
            "this time. Logging how you feel helps you see your own pattern."
    },
    Luteal: {
        title: "Keep routines steady",
        text:
            "Some people notice tiredness, mood changes or bloating " +
            "before a period. Regular sleep and meals can help."
    }
};

export function buildRecommendations({ phase, logs, pattern }) {
    const items = [];

    // --- Based on the user's own recent daily logs --------------------
    if (logs && logs.count >= MIN_LOGS_FOR_LIFESTYLE_TIPS) {
        const n = logs.count;

        if (logs.avgSleep != null && logs.avgSleep < 6) {
            items.push({
                id: "sleep",
                priority: 1,
                title: "Try to get more sleep",
                text: "Aim for regular, sufficient sleep. A steady bedtime helps.",
                because: `Your last ${n} logs average ${logs.avgSleep} hours of sleep.`
            });
        }

        if (logs.avgStress != null && logs.avgStress >= 7) {
            items.push({
                id: "stress",
                priority: 1,
                title: "Make room for stress relief",
                text:
                    "Short breaks, a walk, breathing exercises or talking to " +
                    "someone you trust can help. If stress stays high for " +
                    "several days, consider speaking to a qualified professional.",
                because: `Your stress averages ${logs.avgStress} out of 10 over your last ${n} logs.`
            });
        }

        if (logs.avgExercise != null && logs.avgExercise < 10) {
            items.push({
                id: "movement",
                priority: 2,
                title: "Add a little gentle movement",
                text: "Even a short walk most days can help how you feel.",
                because: `Your last ${n} logs average ${logs.avgExercise} minutes of exercise.`
            });
        }

        if (logs.avgPain != null && logs.avgPain >= 6) {
            items.push({
                id: "pain",
                priority: 1,
                title: "Keep an eye on pain",
                text:
                    "Rest and gentle care may help. If pain is strong, keeps " +
                    "coming back or stops you doing normal things, please see " +
                    "a doctor.",
                because: `Your pain level averages ${logs.avgPain} out of 10 over your last ${n} logs.`
            });
        }

        if (logs.topSymptoms && logs.topSymptoms.length > 0) {
            const top = logs.topSymptoms[0];

            if (top.count >= 3) {
                items.push({
                    id: "symptom",
                    priority: 3,
                    title: `Notice patterns in ${top.name.toLowerCase()}`,
                    text:
                        "Check whether it appears at the same point in your " +
                        "cycle. Sharing this log with a doctor can help if " +
                        "it bothers you.",
                    because: `${top.name} appears in ${top.count} of your last ${n} logs.`
                });
            }
        }
    }

    // --- Based on the estimated cycle phase ---------------------------
    if (phase && PHASE_TIPS[phase.phase]) {
        items.push({
            id: "phase",
            priority: 3,
            ...PHASE_TIPS[phase.phase],
            because:
                `Your estimated phase is ${phase.phase} (cycle day ` +
                `${phase.cycleDay}). This is an estimate, not a measurement.`
        });
    }

    // --- Based on the cycle pattern check -----------------------------
    if (pattern?.status === "Some variation" || pattern?.status === "Irregular pattern") {
        items.push({
            id: "pattern",
            priority: 2,
            title: "Keep recording your cycles",
            text:
                "Keep logging period dates so the pattern is clear. If your " +
                "cycles stay very different from each other, or periods " +
                "stop, it is worth talking to a doctor.",
            because: `Your latest pattern check shows: ${pattern.status}.`
        });
    } else if (pattern?.status === "Not enough data") {
        items.push({
            id: "more-data",
            priority: 3,
            title: "Record a few more cycles",
            text: "Estimates get more personal as you record more cycles.",
            because: "The pattern check needs at least 3 completed cycles."
        });
    }

    if (items.length === 0) {
        items.push({
            id: "keep-logging",
            priority: 3,
            title: "Keep logging",
            text:
                "Nothing stands out in your recent records. Regular logging " +
                "lets this page give you more specific suggestions.",
            because: "There is not enough recent data for specific suggestions."
        });
    }

    return items
        .sort((a, b) => a.priority - b.priority)
        .slice(0, 6)
        .map(({ priority, ...rest }) => rest);
}