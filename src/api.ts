import axios from 'axios'
import { ElMessage } from 'element-plus'

const http = axios.create({
  baseURL: import.meta.env.VITE_API_BASE || '/api',
  timeout: 60000,
})

http.interceptors.request.use((c) => {
  const t = localStorage.getItem('fis_token')
  if (t) c.headers.Authorization = `Bearer ${t}`
  return c
})

http.interceptors.response.use(
  (r) => {
    if (r.data?.code !== 0) {
      return Promise.reject(new Error(r.data?.message || '请求失败'))
    }
    return r.data.data
  },
  (e) => {
    const msg = e.response?.data?.message || e.message || '网络异常'
    if (e.response?.status === 401) {
      localStorage.removeItem('fis_token')
      if (location.pathname !== '/login') {
        location.href = '/login'
      }
    }
    ElMessage.error(msg)
    return Promise.reject(new Error(msg))
  }
)

export default http