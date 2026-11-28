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

feedback:{

actualPeriodDate:Date,

predictionError:Number,

accuracy:Number

},

// Module 2: anomaly / irregular-cycle detection result for this
// prediction. This is a non-diagnostic signal only (see anomaly.py).
anomalyDetection:{

score:Number,

status:String,

riskLevel:String,

reason:String,

error:String

}

},{
timestamps:true
});

export default mongoose.model("Prediction",predictionSchema);