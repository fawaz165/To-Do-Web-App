import express from 'express';
import {
  calendarController,
  deleteTodoController,
  editFormController,
  formController,
  saveTodoController,
  todoController,
  toggleTaskStatus,
  updateTodoController,
} from '../controllers/todoController.js';
import { noCache } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(noCache);

router.get('/todo', todoController);
router.get('/todo/new', formController);
router.post('/todo/save', saveTodoController);
router.get('/todo/edit/:id', editFormController);
router.put('/todo/:id', updateTodoController);
router.delete('/todo/:id', deleteTodoController);
router.post('/toggle-status/:id', toggleTaskStatus);
router.get('/calendar', calendarController);

export default router;
