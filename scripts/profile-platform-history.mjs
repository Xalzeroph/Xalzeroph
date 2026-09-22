import { crossedMilestones, daysSince, finite, hash, isoDate, unique } from './profile-platform-utils.mjs';

export const buildProfileSnapshot = profile => {
  const repos=(profile?.repositories?.source||[]).map(repo=>({name:repo.name,stars:finite(repo.stars),forks:finite(repo.forks),pushedAt:repo.pushedAt||'',updatedAt:repo.updatedAt||'',createdAt:repo.createdAt||''}));
  const contributions=profile?.contributions?.current?.summary||{};
  const recentPullRequests=profile?.contributions?.collaboration?.recentPullRequests||[];
  const achievements=(profile?.achievements||[]).map(item=>item.slug||item.name||item.title).filter(Boolean).sort();
  const releases=(profile?.releases||[]).map(item=>`${item.repo||''}@${item.tag||''}`).filter(Boolean).sort();
  const languages=(profile?.languages||[]).map(item=>item.name).filter(Boolean).sort();
  const topics=unique((profile?.researchSignals||[]).map(item=>item.slug)).sort();
  return {date:isoDate(),followers:finite(profile?.identity?.followers),following:finite(profile?.identity?.following),publicRepos:finite(profile?.identity?.publicRepos),repositories:repos,totals:{repos:finite(profile?.repositories?.totals?.repos),stars:finite(profile?.repositories?.totals?.stars),forks:finite(profile?.repositories?.totals?.forks),active30:finite(profile?.repositories?.totals?.active30),contributions365:finite(contributions.totalContributions||contributions.total),activeDays365:finite(contributions.activeDays),releases:releases.length,externalPullRequests:finite(profile?.contributions?.collaboration?.contributorPortfolio?.searchTotal)},achievements,releases,languages,topics,recentMergedPullRequests:recentPullRequests.filter(x=>String(x.state||'').toUpperCase()==='MERGED').map(x=>`${x.repository||''}#${x.number||0}`).sort()};
};

export const updateProfileHistory = (history, snapshot, limit=3650) => {
  const compact={date:snapshot.date,followers:snapshot.followers,following:snapshot.following,publicRepos:snapshot.publicRepos,...snapshot.totals,achievementCount:snapshot.achievements.length,languageCount:snapshot.languages.length,topicCount:snapshot.topics.length};
  const out=(history||[]).filter(x=>x?.date&&x.date!==compact.date); out.push(compact); out.sort((a,b)=>a.date.localeCompare(b.date)); return out.slice(-limit);
};

export const buildProfileEvents = (previous,current,previousEvents=[],limit=512) => {
  const events=[];
  const push=(type,key,payload={},occurredAt=current.date)=>{ const id=hash({type,key,occurredAt,payload}).slice(0,20); events.push({id,type,key,occurredAt,...payload}); };
  if (previous) {
    const beforeRepos=new Map((previous.repositories||[]).map(x=>[x.name,x])), afterRepos=new Map((current.repositories||[]).map(x=>[x.name,x]));
    for (const [name,repo] of afterRepos) {
      if (!beforeRepos.has(name)) push('RepositoryCreated',name,{repository:name});
      const prior=beforeRepos.get(name);
      if (prior) {
        for (const milestone of crossedMilestones(prior.stars,repo.stars)) push('StarMilestone',name+':'+milestone,{repository:name,milestone,stars:repo.stars});
        const beforeDormant=daysSince(prior.pushedAt)>=90, afterDormant=daysSince(repo.pushedAt)>=90;
        if (beforeDormant&&!afterDormant) push('RepositoryActivated',name,{repository:name});
        if (!beforeDormant&&afterDormant) push('RepositoryDormant',name,{repository:name});
      }
    }
    const diff=(a,b)=>{const s=new Set(a||[]);return (b||[]).filter(x=>!s.has(x));};
    for (const item of diff(previous.releases,current.releases)) push('ReleasePublished',item,{release:item});
    for (const item of diff(previous.achievements,current.achievements)) push('AchievementUnlocked',item,{achievement:item});
    for (const item of diff(previous.languages,current.languages)) push('LanguageEntered',item,{language:item});
    for (const item of diff(previous.topics,current.topics)) push('TopicEntered',item,{topic:item});
    for (const item of diff(previous.recentMergedPullRequests,current.recentMergedPullRequests)) push('ExternalPRMerged',item,{pullRequest:item});
  }
  const byId=new Map(); for (const event of [...(previousEvents||[]),...events]) byId.set(event.id,event);
  return [...byId.values()].sort((a,b)=>String(a.occurredAt).localeCompare(String(b.occurredAt))||a.id.localeCompare(b.id)).slice(-limit);
};

export const buildProfileArchive = history => {
  const months=new Map(),years=new Map();
  for (const row of history) for (const [key,map] of [[String(row.date).slice(0,7),months],[String(row.date).slice(0,4),years]]) {
    const current=map.get(key)||{key,first:row,last:row,peakStars:0,peakContributions365:0}; current.last=row; current.peakStars=Math.max(current.peakStars,finite(row.stars)); current.peakContributions365=Math.max(current.peakContributions365,finite(row.contributions365)); map.set(key,current);
  }
  const normalize=map=>[...map.values()].sort((a,b)=>a.key.localeCompare(b.key)).map(x=>({period:x.key,first:x.first,last:x.last,starDelta:finite(x.last.stars)-finite(x.first.stars),followerDelta:finite(x.last.followers)-finite(x.first.followers),peakStars:x.peakStars,peakContributions365:x.peakContributions365}));
  return {contract:'profile-time-machine-v1',months:normalize(months),years:normalize(years)};
};
