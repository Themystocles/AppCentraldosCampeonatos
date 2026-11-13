import type { Match, Standing, TournamentClub } from '@src/types/match';

export type Fixture = {
  round_number: number;
  home_team_id: string;
  away_team_id: string;
};

export type GroupFixture = Fixture & {
  group_name: string;
};

export type CompetitionGroup = {
  name: string;
  teamIds: readonly string[];
};

export type ScoringRules = {
  points_win: number;
  points_draw: number;
  points_loss: number;
};

export function generateRoundRobinFixtures(
  teamIds: readonly string[],
  returnLeg = false
): Fixture[] {
  if (teamIds.length < 2) {
    throw new Error('O torneio precisa de pelo menos dois clubes.');
  }
  if (new Set(teamIds).size !== teamIds.length || teamIds.some((id) => !id.trim())) {
    throw new Error('Os clubes participantes devem ser únicos e válidos.');
  }

  const circle: (string | null)[] = [...teamIds];
  if (circle.length % 2 !== 0) {
    circle.push(null);
  }

  const roundsPerLeg = circle.length - 1;
  const firstLeg: Fixture[] = [];

  for (let roundIndex = 0; roundIndex < roundsPerLeg; roundIndex += 1) {
    for (let pairIndex = 0; pairIndex < circle.length / 2; pairIndex += 1) {
      const left = circle[pairIndex];
      const right = circle[circle.length - 1 - pairIndex];
      if (left === null || right === null) {
        continue;
      }

      const leftHosts = (roundIndex + pairIndex) % 2 === 0;
      firstLeg.push({
        round_number: roundIndex + 1,
        home_team_id: leftHosts ? left : right,
        away_team_id: leftHosts ? right : left,
      });
    }

    const fixedTeam = circle[0];
    const rotatingTeams = circle.slice(1);
    const lastTeam = rotatingTeams.pop();
    if (fixedTeam === undefined || lastTeam === undefined) {
      throw new Error('Não foi possível gerar a tabela do torneio.');
    }
    rotatingTeams.unshift(lastTeam);
    circle.splice(0, circle.length, fixedTeam, ...rotatingTeams);
  }

  if (!returnLeg) {
    return firstLeg;
  }

  return [
    ...firstLeg,
    ...firstLeg.map((fixture) => ({
      ...fixture,
      round_number: fixture.round_number + roundsPerLeg,
      home_team_id: fixture.away_team_id,
      away_team_id: fixture.home_team_id,
    })),
  ];
}

export function generateGroupFixtures(
  groups: readonly CompetitionGroup[],
  returnLeg = false
): GroupFixture[] {
  if (groups.length < 2) {
    throw new Error('A fase de grupos precisa de pelo menos dois grupos.');
  }

  const normalizedNames = groups.map((group) => group.name.trim());
  if (
    normalizedNames.some((name) => !name || name.length > 40) ||
    new Set(normalizedNames.map((name) => name.toLocaleLowerCase())).size !==
      normalizedNames.length
  ) {
    throw new Error('Os nomes dos grupos devem ser únicos e ter até 40 caracteres.');
  }

  const allTeamIds = groups.flatMap((group) => group.teamIds);
  if (new Set(allTeamIds).size !== allTeamIds.length) {
    throw new Error('Cada clube deve pertencer a apenas um grupo.');
  }

  return groups.flatMap((group, index) =>
    generateRoundRobinFixtures(group.teamIds, returnLeg).map((fixture) => ({
      ...fixture,
      group_name: normalizedNames[index],
    }))
  );
}

export function generateKnockoutFixtures(teamIds: readonly string[]): Fixture[] {
  if (
    teamIds.length < 2 ||
    (teamIds.length & (teamIds.length - 1)) !== 0 ||
    new Set(teamIds).size !== teamIds.length ||
    teamIds.some((id) => !id.trim())
  ) {
    throw new Error('O mata-mata precisa de 2 ou mais clubes em quantidade de potência de 2.');
  }

  return Array.from({ length: teamIds.length / 2 }, (_, index) => ({
    round_number: 1,
    home_team_id: teamIds[index],
    away_team_id: teamIds[teamIds.length - 1 - index],
  }));
}

export function calculateStandings(
  teams: readonly TournamentClub[],
  matches: readonly Match[],
  scoring: ScoringRules
): Standing[] {
  const rows = new Map<string, Standing>();

  for (const team of teams) {
    rows.set(team.id, {
      team_id: team.id,
      team_name: team.club_name_snapshot,
      played: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      goals_for: 0,
      goals_against: 0,
      goal_difference: 0,
      points: 0,
    });
  }

  for (const match of matches) {
    if (
      match.status !== 'finished' ||
      match.home_score === null ||
      match.away_score === null
    ) {
      continue;
    }

    const home = rows.get(match.home_team_id);
    const away = rows.get(match.away_team_id);
    if (!home || !away) {
      continue;
    }

    home.played += 1;
    away.played += 1;
    home.goals_for += match.home_score;
    home.goals_against += match.away_score;
    away.goals_for += match.away_score;
    away.goals_against += match.home_score;

    if (match.home_score > match.away_score) {
      home.wins += 1;
      away.losses += 1;
      home.points += scoring.points_win;
      away.points += scoring.points_loss;
    } else if (match.home_score < match.away_score) {
      away.wins += 1;
      home.losses += 1;
      away.points += scoring.points_win;
      home.points += scoring.points_loss;
    } else {
      home.draws += 1;
      away.draws += 1;
      home.points += scoring.points_draw;
      away.points += scoring.points_draw;
    }
  }

  return [...rows.values()]
    .map((row) => ({ ...row, goal_difference: row.goals_for - row.goals_against }))
    .sort(
      (a, b) =>
        b.points - a.points ||
        b.wins - a.wins ||
        b.goal_difference - a.goal_difference ||
        b.goals_for - a.goals_for ||
        a.team_name.localeCompare(b.team_name)
    );
}
