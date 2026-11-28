import mongoose from "mongoose";

const medicalRecordSchema=new mongoose.Schema({

user:{
type:mongoose.Schema.Types.ObjectId,
ref:"User",
required:true
},

doctorName:String,

hospital:String,

diagnosis:String,

medications:[String],

prescription:String,

reportUrl:String,

visitDate:Date

},{
timestamps:true
});

export default mongoose.model("MedicalRecord",medicalRecordSchema);