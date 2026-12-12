import mongoose from "mongoose";

const predictionSchema=new mongoose.Schema({

user:{
type:mongoose.Schema.Types.ObjectId,
ref:"User",
required:true
},

predictedNextPeriod:Date,

predictionRange:{
earliest:Date,
latest:Date
},

predictedOvulation:Date,

fertilityWindow:{
start:Date,
end:Date
},

confidence:Number,

reason:String,

// Filled in when the user records when the period really started (step C2).
feedback:{

actualPeriodDate:Date,

// Whole days, actual minus predicted (positive = period came later).
predictionError:Number,

// True/false: did the actual date fall inside predictionRange.
withinWindow:Boolean,

recordedAt:Date,

// Kept only so older saved predictions still load; no longer filled in.
accuracy:Number

},

// Module 2: anomaly / irregular-cycle detection result for this
// prediction. This is a non-diagnostic signal only (see anomaly.py).
anomalyDetection:{

// "score" is kept only so older saved predictions still load.
score:Number,

status:String,

riskLevel:String,

reason:String,

flaggedChecks:[String],

cyclesUsed:Number,

method:String,

// Side signal from the ML model; informational only, never sets status.
modelSignal:{
anomalyScore:Number,
note:String,
error:String
},

error:String

},

// Details of how this prediction was made (added in step C1).
stage:String,

predictedCycleLength:Number,

ageGroup:String,

ageGroupPolicy:{
method:String,
reason:String,
supportedByTrainingData:Boolean,
note:String
},

windowMethod:String,

explanation:{
summary:String,
factors:[{
factor:String,
label:String,
value:String,
effectDays:Number,
text:String
}],
note:String
},

lifestyleInputs:{
stress:String,
sleep:String,
exercise:String,
diet:String
},

modelVersion:String

},{
timestamps:true
});

export default mongoose.model("Prediction",predictionSchema);