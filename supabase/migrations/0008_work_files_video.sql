-- 0008: Raise file size limit for guide videos

update storage.buckets
   set file_size_limit = 209715200          -- 200 MB
 where id = 'work-files';
