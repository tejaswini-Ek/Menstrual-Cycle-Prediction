import mongoose from "mongoose";

const cycleHistorySchema=new mongoose.Schema({

user:{
type:mongoose.Schema.Types.ObjectId,
ref:"User",
required:true
},

cycleStart:{
type:Date,
required:true
},

cycleEnd:{
type:Date
},

cycleLength:Number,

bleedingDays:Number,

ovulationDate:Date,

cyclePhase:{
type:String,
enum:["Menstrual","Follicular","Ovulation","Luteal"]
},

isIrregular:{
type:Boolean,
default:false
},

notes:{
    type:String,
    default:""
}

},{
timestamps:true
});

export default mongoose.model("CycleHistory",cycleHistorySchema);