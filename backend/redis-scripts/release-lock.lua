local lock_key = KEYS[1]
local token = ARGV[1]

-- it may have expired and belong to someone else by now
if redis.call('GET', lock_key) == token then
  return redis.call('DEL', lock_key)
end

return 0
