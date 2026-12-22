import crypto from 'crypto';
import mongoose from 'mongoose';
import Todo from '../models/Todo.js';
import { wantsJson } from '../middleware/authMiddleware.js';
import {
  formatDueDateDisplay,
  isTaskOverdue,
  sortTasksByPriority,
  toUtcDateKey,
} from '../utils/dateUtils.js';
import { validateTaskInput } from '../utils/validation.js';

const NOTICE_MESSAGES = {
  created: { type: 'success', text: 'Task created successfully.' },
  updated: { type: 'success', text: 'Task updated successfully.' },
  deleted: { type: 'success', text: 'Task deleted successfully.' },
  duplicate: { type: 'info', text: 'Duplicate submission ignored. Your task is already saved.' },
};

function generateSubmissionToken() {
  return crypto.randomBytes(16).toString('hex');
}

function formatReminderInputValue(reminder) {
  if (!reminder) return '';
  const dt = new Date(reminder);
  if (Number.isNaN(dt.getTime())) return '';
  const local = new Date(dt.getTime() - dt.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

export async function todoController(req, res) {
  try {
    const rawTodos = await Todo.find({ user: req.user._id }).lean();

    const todos = rawTodos.map((task) => ({
      ...task,
      dueDateKey: toUtcDateKey(task.dueDate),
      dueDateFormatted: formatDueDateDisplay(task.dueDate),
      isOverdue: isTaskOverdue(task),
    }));

    const completedTasks = sortTasksByPriority(todos.filter((t) => t.status === 'Completed'));
    const pendingTasks = sortTasksByPriority(todos.filter((t) => t.status !== 'Completed'));
    const overdueTasks = pendingTasks.filter((t) => t.isOverdue);

    const totalTasks = todos.length;
    const completedCount = completedTasks.length;
    const pendingCount = pendingTasks.length;

    const noticeKey = typeof req.query.notice === 'string' ? req.query.notice : '';
    const notice = NOTICE_MESSAGES[noticeKey] || null;

    return res.render('todo', {
      todos,
      completedTasks,
      pendingTasks,
      overdueTasks,
      totalTasks,
      completedCount,
      pendingCount,
      notice,
    });
  } catch (err) {
    console.error('Error loading dashboard:', err.message);
    return res.status(500).render('error', {
      title: 'Dashboard Unavailable',
      statusCode: 500,
      message: 'We could not load your tasks right now. Please try again shortly.',
      backUrl: '/',
    });
  }
}

export function formController(req, res) {
  return res.render('form', {
    error: null,
    values: {},
    submissionToken: generateSubmissionToken(),
  });
}

export async function saveTodoController(req, res) {
  const { error: validationError, values } = validateTaskInput(req.body, { isUpdate: false });
  if (validationError) {
    const fallbackToken =
      typeof req.body?.submissionToken === 'string' && req.body.submissionToken.trim()
        ? req.body.submissionToken.trim()
        : generateSubmissionToken();

    if (wantsJson(req)) {
      return res.status(400).json({ success: false, message: validationError });
    }
    return res.status(400).render('form', {
      error: validationError,
      values: req.body || {},
      submissionToken: fallbackToken,
    });
  }

  try {
    if (values.submissionToken) {
      const duplicate = await Todo.findOne({
        user: req.user._id,
        submissionToken: values.submissionToken,
      }).lean();

      if (duplicate) {
        if (wantsJson(req)) {
          return res.status(200).json({
            success: true,
            duplicate: true,
            task: duplicate,
          });
        }
        return res.redirect('/todo?notice=duplicate');
      }
    }

    const created = await Todo.create({
      user: req.user._id,
      title: values.title,
      description: values.description,
      dueDate: values.dueDate,
      priority: values.priority,
      category: values.category,
      reminder: values.reminder,
      submissionToken: values.submissionToken || null,
    });

    if (wantsJson(req)) {
      return res.status(201).json({ success: true, task: created });
    }
    return res.redirect('/todo?notice=created');
  } catch (err) {
    if (err && err.code === 11000) {
      if (wantsJson(req)) {
        return res.status(200).json({ success: true, duplicate: true });
      }
      return res.redirect('/todo?notice=duplicate');
    }

    console.error('Error saving task:', err.message);
    if (wantsJson(req)) {
      return res.status(500).json({ success: false, message: 'Failed to create task.' });
    }
    return res.status(500).render('form', {
      error: 'Unable to save task right now. Please try again.',
      values: req.body || {},
      submissionToken: generateSubmissionToken(),
    });
  }
}

export async function editFormController(req, res) {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).render('error', {
      title: 'Invalid Task ID',
      statusCode: 400,
      message: 'The requested task ID is invalid.',
      backUrl: '/todo',
    });
  }

  try {
    const foundTodo = await Todo.findOne({ _id: id, user: req.user._id }).lean();
    if (!foundTodo) {
      return res.status(404).render('error', {
        title: 'Task Not Found',
        statusCode: 404,
        message: 'Task not found or you do not have permission to edit it.',
        backUrl: '/todo',
      });
    }

    return res.render('edit_form', {
      todo: {
        ...foundTodo,
        dueDateInput: toUtcDateKey(foundTodo.dueDate) || '',
        reminderInput: formatReminderInputValue(foundTodo.reminder),
      },
      error: null,
    });
  } catch (err) {
    console.error('Error loading edit form:', err.message);
    return res.status(500).render('error', {
      title: 'Server Error',
      statusCode: 500,
      message: 'Unable to load the task editor right now.',
      backUrl: '/todo',
    });
  }
}

export async function updateTodoController(req, res) {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    if (wantsJson(req)) {
      return res.status(400).json({ success: false, message: 'Invalid task ID.' });
    }
    return res.status(400).render('error', {
      title: 'Invalid Task ID',
      statusCode: 400,
      message: 'The requested task ID is invalid.',
      backUrl: '/todo',
    });
  }

  const { error: validationError, values } = validateTaskInput(req.body, { isUpdate: true });
  if (validationError) {
    if (wantsJson(req)) {
      return res.status(400).json({ success: false, message: validationError });
    }
    return res.status(400).render('edit_form', {
      todo: {
        _id: id,
        title: req.body?.title || '',
        description: req.body?.description || '',
        priority: req.body?.priority || 'Medium',
        status: req.body?.status || 'Pending',
        dueDateInput: req.body?.dueDate || '',
        reminderInput: req.body?.reminder || '',
      },
      error: validationError,
    });
  }

  try {
    const updateFields = {
      title: values.title,
      description: values.description,
      dueDate: values.dueDate,
      priority: values.priority,
      category: values.category,
      reminder: values.reminder,
    };
    if (values.status) {
      updateFields.status = values.status;
    }

    const updated = await Todo.findOneAndUpdate(
      { _id: id, user: req.user._id },
      { $set: updateFields },
      { returnDocument: 'after', runValidators: true }
    ).lean();

    if (!updated) {
      if (wantsJson(req)) {
        return res.status(404).json({ success: false, message: 'Task not found.' });
      }
      return res.status(404).render('error', {
        title: 'Task Not Found',
        statusCode: 404,
        message: 'Task not found or you do not have permission to update it.',
        backUrl: '/todo',
      });
    }

    if (wantsJson(req)) {
      return res.status(200).json({ success: true, task: updated });
    }
    return res.redirect('/todo?notice=updated');
  } catch (err) {
    console.error('Error updating task:', err.message);
    if (wantsJson(req)) {
      return res.status(500).json({ success: false, message: 'Failed to update task.' });
    }
    return res.status(500).render('error', {
      title: 'Update Failed',
      statusCode: 500,
      message: 'Unable to update task right now. Please try again.',
      backUrl: '/todo',
    });
  }
}

export async function deleteTodoController(req, res) {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    if (wantsJson(req)) {
      return res.status(400).json({ success: false, message: 'Invalid task ID.' });
    }
    return res.status(400).render('error', {
      title: 'Invalid Task ID',
      statusCode: 400,
      message: 'The requested task ID is invalid.',
      backUrl: '/todo',
    });
  }

  try {
    const deleted = await Todo.findOneAndDelete({ _id: id, user: req.user._id }).lean();
    if (!deleted) {
      if (wantsJson(req)) {
        return res.status(404).json({ success: false, message: 'Task not found.' });
      }
      return res.status(404).render('error', {
        title: 'Task Not Found',
        statusCode: 404,
        message: 'Task not found or you do not have permission to delete it.',
        backUrl: '/todo',
      });
    }

    if (wantsJson(req)) {
      return res.status(200).json({ success: true });
    }
    return res.redirect('/todo?notice=deleted');
  } catch (err) {
    console.error('Error deleting task:', err.message);
    if (wantsJson(req)) {
      return res.status(500).json({ success: false, message: 'Failed to delete task.' });
    }
    return res.status(500).render('error', {
      title: 'Delete Failed',
      statusCode: 500,
      message: 'Unable to delete task right now. Please try again.',
      backUrl: '/todo',
    });
  }
}

export async function toggleTaskStatus(req, res) {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    if (wantsJson(req)) {
      return res.status(400).json({ success: false, message: 'Invalid task ID.' });
    }
    return res.status(400).render('error', {
      title: 'Invalid Task ID',
      statusCode: 400,
      message: 'The requested task ID is invalid.',
      backUrl: '/todo',
    });
  }

  try {
    const task = await Todo.findOne({ _id: id, user: req.user._id });
    if (!task) {
      if (wantsJson(req)) {
        return res.status(404).json({ success: false, message: 'Task not found.' });
      }
      return res.status(404).render('error', {
        title: 'Task Not Found',
        statusCode: 404,
        message: 'Task not found or you do not have permission to modify it.',
        backUrl: '/todo',
      });
    }

    task.status = task.status === 'Completed' ? 'Pending' : 'Completed';
    await task.save();

    const allTasks = await Todo.find({ user: req.user._id }).select('status').lean();
    const completedCount = allTasks.filter((t) => t.status === 'Completed').length;
    const totalCount = allTasks.length;
    const pendingCount = totalCount - completedCount;

    if (wantsJson(req)) {
      return res.json({
        success: true,
        status: task.status,
        isOverdue: isTaskOverdue(task),
        total: totalCount,
        completed: completedCount,
        pending: pendingCount,
      });
    }
    return res.redirect('/todo');
  } catch (err) {
    console.error('Error toggling task status:', err.message);
    if (wantsJson(req)) {
      return res.status(500).json({ success: false, message: 'Failed to update task status.' });
    }
    return res.status(500).render('error', {
      title: 'Update Failed',
      statusCode: 500,
      message: 'Unable to update task status right now.',
      backUrl: '/todo',
    });
  }
}

export async function calendarController(req, res) {
  try {
    const tasks = await Todo.find({ user: req.user._id }).lean();

    let unscheduledCount = 0;
    const tasksByDate = tasks.reduce((acc, task) => {
      const dateKey = toUtcDateKey(task.dueDate);
      if (dateKey) {
        if (!acc[dateKey]) acc[dateKey] = [];
        acc[dateKey].push({
          id: String(task._id),
          title: task.title,
          priority: task.priority || 'Medium',
          status: task.status || 'Pending',
          description: task.description || '',
          dueDate: dateKey,
        });
      } else {
        unscheduledCount += 1;
      }
      return acc;
    }, {});

    return res.render('calendar', { tasksByDate, unscheduledCount });
  } catch (err) {
    console.error('Error loading calendar:', err.message);
    return res.status(500).render('error', {
      title: 'Calendar Unavailable',
      statusCode: 500,
      message: 'Unable to load the calendar right now.',
      backUrl: '/todo',
    });
  }
}
