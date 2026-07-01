import mongoose from "mongoose";

const Schema = mongoose.Schema;

const todo  = new Schema({
  title:{
    type:String,
    required:true,
  },
  description:{
    type:String,
    required:true,
  },
  status: {
    type: String,
    enum: ['Pending', 'Completed'],
    default: 'Pending'
  },
  dueDate: {
    type: Date,
    required: false
  },
  priority: {
    type: String,
    enum: ["High", "Medium", "Low"],
    default: "Medium"
  },
  category: {
    type: String,
    default: "General"
  },
  reminder: {
    type: Date
  }
})
export default mongoose.model('todo',todo)