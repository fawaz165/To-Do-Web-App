import mongoose from 'mongoose';

const todoSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    description: {
      type: String,
      default: '',
      trim: true,
      maxlength: 2000,
    },
    status: {
      type: String,
      enum: ['Pending', 'Completed'],
      default: 'Pending',
    },
    dueDate: {
      type: Date,
      default: null,
    },
    priority: {
      type: String,
      enum: ['High', 'Medium', 'Low'],
      default: 'Medium',
    },
    category: {
      type: String,
      trim: true,
      default: 'General',
      maxlength: 50,
    },
    reminder: {
      type: Date,
      default: null,
    },
    submissionToken: {
      type: String,
      default: null,
    },
  },
  { timestamps: true }
);

todoSchema.index({ user: 1, status: 1, dueDate: 1 });
todoSchema.index(
  { user: 1, submissionToken: 1 },
  {
    unique: true,
    partialFilterExpression: { submissionToken: { $type: 'string' } },
  }
);

export default mongoose.model('Todo', todoSchema, 'todos');
