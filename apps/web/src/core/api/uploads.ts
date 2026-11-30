import type { UploadedImage } from '@tawsela/shared';
import { createContext, useContext } from 'react';
import { api } from './client';

/** Where a form's photos go: the admin's route, or /partner's own (D18) inside the partner's screens. */
export const UploadPath = createContext('/admin/uploads');
export const useUploadPath = () => useContext(UploadPath);

export function uploadImage(file: File, path = '/admin/uploads') {
  const form = new FormData();
  form.append('image', file);
  return api.request<UploadedImage>(path, { method: 'POST', body: form });
}
