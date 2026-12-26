import multer from 'multer'
import { AppError } from '../utils/appError.js'
import { MAX_IMAGE_SIZE } from '../services/uploadService.js'

const uploader = multer({
  storage: multer.memoryStorage(),
  limits: {
    files: 1,
    fields: 0,
    fileSize: MAX_IMAGE_SIZE
  },
  fileFilter(_req, file, callback) {
    if (!file.mimetype.startsWith('image/')) {
      callback(new AppError(400, 40000, 'only image uploads are allowed'))
      return
    }

    callback(null, true)
  }
})

export function uploadImage(req, res, next) {
  uploader.single('file')(req, res, (error) => {
    if (!error && !req.file) {
      next(new AppError(400, 40000, 'file is required'))
      return
    }

    if (error instanceof AppError) {
      next(error)
      return
    }

    if (error?.code === 'LIMIT_FILE_SIZE') {
      next(new AppError(400, 40000, 'image file is too large'))
      return
    }

    if (error) {
      next(new AppError(400, 40000, 'image upload failed'))
      return
    }

    next()
  })
}
