import { useRef, useState } from 'react';
import { getJob, uploadFile } from '@/lib/api';
import { Job, Media, UploadResponse } from '@/lib/types';

export function useMediaUpload() {
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState<'idle' | 'uploading' | 'processing' | 'done' | 'error'>('idle');
  const [mediaId, setMediaId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  async function pollJob(jobId: string) {
    setStatus('processing');
    if (pollTimerRef.current) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }

    return new Promise((resolve, reject) => {
      pollTimerRef.current = window.setInterval(async () => {
        try {
          const job = await getJob(jobId);
          setProgress(job.progress);
          if (job.status === 'done') {
            setStatus('done');
            if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
            pollTimerRef.current = null;
            resolve(job);
          }
          if (job.status === 'error') {
            setStatus('error');
            setError(job.error || 'Processing failed');
            if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
            pollTimerRef.current = null;
            reject(new Error(job.error || 'Processing failed'));
          }
        } catch (pollError) {
          setStatus('error');
          setError(pollError instanceof Error ? pollError.message : 'Processing failed');
          if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
          pollTimerRef.current = null;
          reject(pollError);
        }
      }, 2000);
    });
  }

  async function upload(file: File, jobId?: string) {
    try {
      setError(null);
      setStatus('uploading');
      setProgress(0);
      const response: UploadResponse = await uploadFile(file, setProgress);
      setMediaId(response.mediaId);
      if (jobId) {
        await pollJob(jobId);
      } else {
        setStatus('done');
      }
      return response;
    } catch (uploadError) {
      setStatus('error');
      setError(uploadError instanceof Error ? uploadError.message : 'Upload failed');
      throw uploadError;
    }
  }

  return {
    progress,
    status,
    mediaId,
    error,
    upload,
    pollJob,
    setStatus,
    setMediaId,
    setProgress
  };
}
