import { ApiProperty } from '@nestjs/swagger';

class ChallengeGoalDto {
  @ApiProperty() metric!: string;
  @ApiProperty() current!: number;
  @ApiProperty() target!: number;
}

class DailyMissionDto {
  @ApiProperty() key!: string;
  @ApiProperty() title!: string;
  @ApiProperty() completed!: boolean;
  @ApiProperty() xp!: number;
  @ApiProperty({ type: [ChallengeGoalDto] }) goals!: ChallengeGoalDto[];
}

class DailyMedalDto {
  @ApiProperty() key!: string;
  @ApiProperty() title!: string;
  @ApiProperty() target!: number;
}

class GeneralChallengeDto extends ChallengeGoalDto {
  @ApiProperty() key!: string;
  @ApiProperty() title!: string;
  @ApiProperty() completed!: boolean;
  @ApiProperty() xp!: number;
  @ApiProperty({ enum: ['available', 'plan', 'catalog'] })
  availability!: 'available' | 'plan' | 'catalog';
}

class ListMedalDto {
  @ApiProperty() key!: string;
  @ApiProperty() title!: string;
  @ApiProperty() earned!: boolean;
}

class GeneralChallengeListDto {
  @ApiProperty() key!: string;
  @ApiProperty() title!: string;
  @ApiProperty() description!: string;
  @ApiProperty() bonusXp!: number;
  @ApiProperty({ type: ListMedalDto }) medal!: ListMedalDto;
  @ApiProperty({ type: [GeneralChallengeDto] })
  challenges!: GeneralChallengeDto[];
}

export class ChallengeJourneyDto {
  @ApiProperty() serverTime!: Date;
  @ApiProperty() resetsAt!: Date;
  @ApiProperty() xpChanged!: boolean;
  @ApiProperty({ type: [DailyMissionDto] }) daily!: DailyMissionDto[];
  @ApiProperty() dailyCompletedTotal!: number;
  @ApiProperty({ type: [DailyMedalDto] }) dailyMedals!: DailyMedalDto[];
  @ApiProperty({ type: [GeneralChallengeListDto], nullable: true })
  general!: GeneralChallengeListDto[] | null;
}
